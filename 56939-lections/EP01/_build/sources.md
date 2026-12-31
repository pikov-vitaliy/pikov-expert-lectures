# Where the lecture gets its facts

The team, the release, the hours, and the dates in the lecture are made up. What the standards say is not, and this page shows where to check it. The notes paraphrase the provisions they cite. Slide numbers are in the first column.

## Russian national standard 56939

The current edition took effect on December 20, 2024. The text is in Russian: [2024 edition](https://meganorm.ru/Data/837/83777.pdf), [official record](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64), and the earlier [2016 edition](https://meganorm.ru/Data/626/62688.pdf).

| Slides | Edition and clauses | What the source supports |
|---|---|---|
| 13 | 2024, §§ 4.14–4.15, 5.1.1 | Check applicable requirements before deciding which processes apply. A contract is an example of a project document to inspect. For research and development work, § 4.15 calls for an explicit list of processes in the terms of reference. Planning covers resources, adoption and improvement, and scope. |
| 14 | 2016, § 4.2 and §§ 5.1–5.9. 2024, §§ 4.7–4.8 and §§ 5.1–5.25 | Section 5 has 9 groups of measures in 2016 and 25 processes in 2024. The categories differ, so subtraction cannot establish how many processes are new. A verb used for recommendations in 2016 marks a condition for conformity in 2024. “Must” conveys its force in the later edition. |
| 15 | 2024, §§ 4.7–4.11, 5.1.1.1, 5.1.2.2, 5.1.3.2 | Goal, requirement, and evidence are teaching labels. Periodic review of resource needs is required. Estimates of people and material resources for each current or planned process are optional. A total alone cannot demonstrate that the review took place. |
| 16–17 | 2024, §§ 5.1.2.1–5.1.2.5 and 5.1.3.1–5.1.3.5 | Five requirements have corresponding evidence. The two reviews are periodic. Both plans take both sets of results into account. |
| 08, 16–18, 24 | 2024, §§ 5.1.2.1, 5.1.3.1 | List implemented and unimplemented processes. For those in use, record both adequacy and conformity with reference to this standard, other applicable secure development standards, and the tools and technologies used. A single analyzer run provides only one observation. |
| 16, 18–19, 32 | 2024, §§ 5.1.2.3, 5.1.3.1–5.1.3.3 | The process development plan sequences adoption by priority and available resources. Include planned organizational and staffing changes, tool purchases, and training costs. The parser priority is an excerpt. |
| 16, 19, 30–31 | 2024, §§ 5.1.2.4, 5.1.3.1–5.1.3.2, 5.1.3.4 | The implementation plan identifies goals, dates, stages, required resources, and responsible employees. The example ticket is a draft with an open assignment. Two separate ticket fields are a teaching choice. |
| 04–07, 16, 24 | 2024, §§ 5.1.2.5, 5.1.3.5 | Identify the software covered and justify the selection. The example uses version, parser, service API, and shipped libraries. Scope alone cannot establish that the flagged code is in a particular build. |
| 17 | 2024, § 4.11 and notes to §§ 5.1.3.3–5.1.3.4 | Both plans may be kept in a task management system. Saved logs and tool output can support the specific requirements they demonstrate. Five separate files are unnecessary. |

## Partial overlaps

| Slides | Public source | Use and limits |
|---|---|---|
| 30–31 | [NIST SP 800-218, SSDF 1.1, Table 1, PO.2.1, PDF page 15](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf#page=15) and 56939-2024, § 5.1.3.4 | PO.2 is the practice. Task PO.2.1 addresses creating roles and adjusting responsibilities as needed throughout the software development life cycle, with periodic review and updates as needed. A list can help locate responsible staff. That task alone cannot supply project dates, stages, goals, or resource commitments. |
| 32 | [OWASP Software Assurance Maturity Model](https://owaspsamm.org/about/), [Strategy and Metrics](https://owaspsamm.org/model/governance/strategy-and-metrics/), [stream A, Create and Promote, level 2, G-SM-A-2](https://owaspsamm.org/model/governance/strategy-and-metrics/stream-a/) and 56939-2024, §§ 5.1.2.3, 5.1.3.1–5.1.3.3 | Publish a unified application security strategy. The plan spans 1–3 years. Align the plan and budget with business priorities and risk tolerance, define measurable milestones, and secure stakeholder and development team support. Reuse relevant budget and milestones. Check the process development plan separately against both reviews and the required contents. |

## The teaching example

Importer 2.0, its parser, the team, the release policy, the hours, and the 30, 60, and 90-day targets exist only in this lecture. A finished worksheet shows how a team might plan one change. It doesn't show that the product is safe to release or that the team conforms to a standard.
