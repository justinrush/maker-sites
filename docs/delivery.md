# Mission schedule

Mission 1 establishes this repository and its design. Launch 2A and 2B in parallel. Once 2A lands, three independent feature agents can work from the same interfaces and fixtures while deployment work continues.

| Mission and tracking issue | Start after | Owner and repository | Completion check |
| --- | --- | --- | --- |
| [2A · Application foundation](https://github.com/justinrush/maker-sites/issues/1) | Mission 1 | Codex · maker-sites | A contributor can start both fixture shops and run the tests from a fresh public clone without credentials. Document the commands and binding names. Verify fixture isolation and provide a usage example for each parallel feature team. |
| [2B · Deployment foundation](https://github.com/justinrush/maker-sites/issues/2) | Mission 1 | Claude · maker-sites-infra | Verify staging TLS, safe retry, quota visibility and a repeatable deploy. Record the revision, billing settings and any owner action in the private repo. Coordinate changes to public deployment inputs through the architecture document. |
| [3A · Sign-in, requests and approval](https://github.com/justinrush/maker-sites/issues/3) | 2A merged | Codex · maker-sites | Exercise the request lifecycle with two owners. Duplicate approval creates one site. A provisioning failure can resume. Cross-owner writes are denied. Distinguish live provider verification from test-double coverage and document pending owner actions. |
| [3B · Maker editor and publishing](https://github.com/justinrush/maker-sites/issues/4) | 2A merged | Claude · maker-sites | Publish a photographed piece and a post, change the piece to sold, and verify the stable product URL. Verify draft images and edits are private, oversized uploads are rejected and switching layouts preserves content. |
| [3C · Public sites and buyer experience](https://github.com/justinrush/maker-sites/issues/5) | 2A merged | Codex · maker-sites | Verify both shops on mobile, including an empty shop, an unknown host, a sold product and the contact destination. Verify host-scoped reads and caching, and that draft content and images cannot be retrieved publicly. |
| [4 · Staging integration and pilot acceptance](https://github.com/justinrush/maker-sites/issues/6) | 2B, 3A, 3B and 3C merged | Claude · application and infrastructure | Verify two-owner isolation, repeat approval, provisioning recovery and current usage against free allowances. Record the release and sanitized acceptance results in the public issue, and live configuration and provider evidence privately. Report remaining launch blockers explicitly. |

## Handoff between agents

Start each mission in a dedicated worktree from main after its prerequisites have merged. The issue records status, acceptance evidence and links to changes. For private changes, record a sanitized summary publicly and keep account details and deployment evidence in the private repo. The mission numbers express merge dependencies. Launch an eligible mission when its prerequisites land, even when another parallel mission is still open.

2A owns the shared interfaces. 3A owns identity and approval, 3B owns editing and publishing, and 3C owns public rendering. For a contract change, update the architecture, typed interface and fixtures in a small shared PR and merge it before consuming the change in feature branches. The public README carries the current local setup instructions once the application exists.

Each owner verifies the issue's acceptance checks, links their PR and records outstanding account-owner actions before handoff. Mission 4 records the tested release and pilot decision. The [product roadmap](product.md) describes the later commerce milestones.
