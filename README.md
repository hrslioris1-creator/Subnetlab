# SubnetLab 2.0

**[🚀 Launch SubnetLab](https://subnetlab-ipv4.affectionatefable4.chatgpt.site)** · [Ελληνικός οδηγός](docs/guide.md) · [Offline HTML](https://github.com/hrslioris1-creator/Subnetlab/raw/refs/heads/main/SubnetLab.html)

Plan IPv4 and IPv6 LANs, compare growth scenarios and see how existing reservations affect allocation. The Greek dashboard runs in a browser without a login. It uses fictional examples, performs address arithmetic locally and never configures devices.

## Try a capacity decision

1. Save the default /24 as Baseline. The four VLANs have 156 endpoints, use 240 addresses and leave a /28.
2. Enter 20% growth and compare with Baseline. The target becomes 188 because each group rounds up separately. All four blocks still fit.
3. At 40% growth the lab needs 126 endpoints plus three reserved addresses. Its block doubles to a /24, leaving the full plan 112 addresses short. Change the parent to 192.168.10.0/23 and inspect the free blocks.
4. Switch to IPv6. Select a VLAN in the topology to inspect its gateway and range. Use the print dialog to save the technical report as a PDF.

## Roadmap delivered in 2.0

These are feature milestones included in one upgrade.

| Milestone | Implementation |
|---|---|
| 1.1 | IPv6 parsing, compressed notation, BigInt arithmetic, one /64 per LAN |
| 1.2 | Integer growth from 0 to 500% with per-group rounding |
| 1.3 | Overlap, containment, family and fragmentation checks for reservations |
| 1.4 | Unique VLAN IDs from 1 to 4094, one group per VLAN |
| 1.5 | Interactive logical star with selectable VLAN nodes |
| 1.6 | Descending allocation with best-fit or first-fit placement |
| 1.7 | Named snapshots, side-by-side comparison, reload and deletion |
| 1.8 | Optional local FastAPI service with SQLite persistence |
| 1.9 | Print-ready A4 technical report, CSV and JSON exports |
| 2.0 | Responsive dashboard, standalone build, Dockerfile and automated checks |

## How allocation works

The same planner.js serves the browser and Node CLI. The Python API runs the CLI with JSON via stdin. Each IPv4 group needs the next power of two covering the projected endpoint count plus network, gateway and broadcast. IPv6 uses /64 blocks and sets aside the first two addresses. IPv6 has no broadcast. Large IPv6 quantities are decimal strings in JSON.

The planner recursively splits aligned CIDRs around reserved ranges. It assigns larger requests first. First fit picks the lowest suitable address. Best fit picks the smallest compatible block, breaking ties by address. It splits the chosen block until it reaches the required size. This is a placement heuristic. It preserves alignment and avoids enumerating individual hosts.

For example, reserve 10.0.0.128/26 in 10.0.0.0/24 and request ten endpoints. Best fit places the /28 in the upper /26 and keeps a whole /25 free. First fit starts at 10.0.0.0 and leaves a largest free block of /26. Both plans use the same number of addresses.

Limits include 64 groups, 32 reservations and one address family per plan. IPv6 input uses hexadecimal groups. Mixed dotted notation, routing policy checks, physical links and live discovery are outside scope. The chart shows proportions, not physical address ordering. The table and exports contain exact values.

## Local development

Open SubnetLab.html directly, or keep index.html beside app.js, planner.js and style.css. The static app stores saved plans in browser storage, which may be restricted for local files. Export before clearing browser data. Exported JSON contains input and result. Pass the input object to the CLI or API.

Use Node.js 22+ and Python 3.12. Run from the repository root.

```sh
node cli.js example.json
python build.py
python -m pip install -r requirements.txt
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Open [local dashboard](http://127.0.0.1:8000) or [interactive API docs](http://127.0.0.1:8000/docs). The local dashboard saves snapshots in SQLite. This single-user service has no login or tenant isolation. Keep it on loopback. Browser snapshots and SQLite are independent.

| Endpoint | Contract |
|---|---|
| POST /api/plan | Send [example.json](example.json) and compare [expected.json](expected.json) |
| POST /api/scenarios | Send an object with name and input fields |
| GET /api/scenarios | Read saved snapshots, newest first |
| DELETE /api/scenarios/{id} | Remove one snapshot by numeric ID |

### Docker

```sh
docker build -t subnetlab .
docker run --rm -p 127.0.0.1:8000:8000 -v subnetlab-data:/data subnetlab
```

### Verification

```sh
python -m unittest verify test_api -v
node --test test_v2.js
python -m pip install playwright
python -m playwright install chromium
python browser_check.py
```

The Python suite uses ipaddress for 117 baseline cases and temporary databases for API tests. Node tests cover IPv6, malformed data, growth, fragmentation and strategy differences. The [workflow](.github/workflows/check.yml) also checks the generated offline file, browser layouts, PDF generation and container response. Rebuild SubnetLab.html after editing the UI or planner. The hosted demo is deployed separately.

## Development

The implementation, documentation and tests were generated with ChatGPT for this portfolio project.
