# SubnetLab

**[Άνοιξε το SubnetLab · Open app](https://subnetlab-ipv4.affectionatefable4.chatgpt.site)**

Ιδιωτική εφαρμογή · Συνδέσου με τον λογαριασμό ChatGPT του ιδιοκτήτη. Η έκδοση αυτή είναι στιγμιότυπο του SubnetLab v1.0.

Offline IPv4 subnet planner with a Greek web interface and a Node.js CLI. A single JavaScript engine powers both interfaces. Python's standard library independently checks the results.

**[Offline HTML file](https://github.com/hrslioris1-creator/Subnetlab/raw/refs/heads/main/SubnetLab.html)** · [Οδηγός στα ελληνικά](docs/guide.md) · [Example input](example.json) · [Expected output](expected.json)

## Try it

Use the **Open app** link above to run the private version directly. For offline use, download **SubnetLab.html** while signed into GitHub and open the saved file in your browser. Alternatively, open **index.html** with **planner.js** in the same folder. No server, dependencies or network access required. Change the visitor count from 18 to 31 to see a shortage of 16 addresses. Export the allocation as CSV or JSON before reloading. The CSV lists assigned LANs. JSON also includes the unused CIDR blocks.

For the command line, use Node.js 22+ and Python 3.10+ for verification.

```sh
node cli.js example.json
node cli.js < example.json > plan.json
python3 verify.py -v
python3 build.py
```

The last command packages the interface and engine as a single offline file, SubnetLab.html. The CLI accepts UTF-8 JSON with a canonical IPv4 CIDR and 1–64 named requests. Counts exclude the gateway. Invalid plans exit with code 1 and a diagnostic on stderr. Exported plans use a different schema from input requests.

## Worked example

A fictional office has one 192.168.10.0/24 block.

| Group | Endpoints | Assigned network | Spare endpoints |
|---|---:|---|---:|
| Lab | 90 | 192.168.10.0/25 | 35 |
| Offices | 40 | 192.168.10.128/26 | 21 |
| Guests | 18 | 192.168.10.192/27 | 11 |
| Printers | 8 | 192.168.10.224/28 | 5 |

The remaining 192.168.10.240/28 is unassigned. Spare endpoints inside an assigned block cannot be reused by a different group without changing the plan.

## Correctness and scope

For n endpoints we reserve the network address, first usable address as gateway, and broadcast. The smallest valid block has size $2^{\lceil\log_2(n+3)\rceil}$. Sorting by decreasing size preserves alignment because each earlier block is an integer multiple of every later block. A single cursor then produces disjoint intervals. For one aligned parent without reservations, the sum of these minimum sizes determines feasibility. The remaining suffix is decomposed into aligned CIDRs. Sorting costs O(k log k) for k groups. No host enumeration is needed.

The planner models address arithmetic only. It accepts /0 through /30 and does not check special-use ranges, existing allocations or routing policies. It never contacts devices. The chart is illustrative. Use the table for exact values.

## Verification

GitHub Actions runs verify.py on pushes and pull requests. The suite checks 100 seeded random cases, 8 explicit plans and 9 invalid inputs. It compares block boundaries, masks, coverage, capacity, alignment and the free suffix with Python ipaddress and integer arithmetic. These tests cover the CLI and planner. Browser layout requires separate checks.

## Development

The initial implementation, tests and documentation were generated with ChatGPT for this portfolio project.
