"""Differential checks against Python's standard IPv4 implementation."""
import ipaddress as ip
import json
import random
import subprocess
import unittest


def run(cidr, counts):
    data = dict(cidr=cidr, requests=[dict(name=f"LAN{i}", count=n)
                                   for i, n in enumerate(counts)])
    return subprocess.run(['node', 'cli.js'], input=json.dumps(data),
                          capture_output=True, text=True, timeout=5)


class PlannerTests(unittest.TestCase):
    def check_plan(self, cidr, counts):
        parent = ip.ip_network(cidr)
        job = run(cidr, counts)
        required = sum(1 << (n+2).bit_length() for n in counts)
        if required > parent.num_addresses:
            self.assertEqual(job.returncode, 1)
            self.assertIn('Λείπουν', job.stderr)
            return
        self.assertEqual(job.returncode, 0, job.stderr)
        data = json.loads(job.stdout)
        self.assertEqual(data['used'], required)
        self.assertEqual(data['size'], parent.num_addresses)
        cursor = int(parent.network_address)
        self.assertCountEqual([s['name'] for s in data['subnets']],
                              [f'LAN{i}' for i in range(len(counts))])
        for s in data['subnets']:
            net = ip.ip_network(s['cidr'])
            n = counts[int(s['name'][3:])]
            self.assertEqual(s['count'], n)
            self.assertEqual(net.num_addresses, 1 << (n+2).bit_length())
            self.assertEqual(s['length'], net.num_addresses)
            self.assertEqual(s['spare'], net.num_addresses-3-n)
            self.assertEqual(cursor, int(net[0]))
            self.assertTrue(net.subnet_of(parent))
            for key, value in dict(mask=net.netmask, gateway=net[1], first=net[2],
                                   last=net[-2], broadcast=net[-1]).items():
                self.assertEqual(s[key], str(value))
            cursor += net.num_addresses
        rest = [] if cursor > int(parent[-1]) else list(
            ip.summarize_address_range(ip.IPv4Address(cursor), parent[-1]))
        self.assertEqual(data['free'], list(map(str, rest)))

    def test_examples(self):
        for counts in [[90,40,18,8], [90,40,31,8], [1], [125,125], [1]*64]:
            self.check_plan('192.168.10.0/24', counts)

    def test_boundaries(self):
        self.check_plan('0.0.0.0/0', [2**32-3])
        self.check_plan('255.255.255.252/30', [1])
        self.check_plan('0.0.0.0/0', [1,2,3])

    def test_invalid(self):
        for cidr in ['10.0.0.1/24', '10.0.0.0/31','256.0.0.0/8','bad']:
            self.assertEqual(run(cidr, [1]).returncode, 1)
        for counts in [[], [0], [1.5], [-2], [1]*65]:
            self.assertEqual(run('10.0.0.0/8', counts).returncode, 1)

    def test_generated(self):
        rng = random.Random(42)
        for _ in range(100):
            prefix = rng.randint(8, 29)
            parent = ip.ip_network((rng.getrandbits(32), prefix), strict=False)
            counts = [rng.randint(1, max(1, parent.num_addresses//10))
                      for _ in range(rng.randint(1, 18))]
            self.check_plan(str(parent), counts)


if __name__ == '__main__':
    unittest.main()
