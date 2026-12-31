# Worksheet: Friday's release and the next 90 days

Pick a release ticket where somebody had to look into a warning. An old one's fine. If you don't have one handy, pretend the parser warning in the example just landed on your team. Use the middle column for your notes. The team, hours, and dates in the right column are fictional.

## Friday's release

| Field | Your release | Example |
|---|---|---|
| Product and version | ____________________ | Importer 2.0 |
| Component and warning | ____________________ | The static analyzer flagged a possible memory error in the C++ parser. |
| Build and report links | ____________________ | Does the report match this build? Compare the commit, build target, and configuration. We don't know yet whether the flagged code ships. |
| Investigator | ____________________ | ______ (unassigned) |
| Availability and next update | ____________________ | Unknown. A developer offered to help Monday morning. We need someone today. |
| Next action | ____________________ | Ask the engineering lead to find someone today and confirm an update time. That engineer checks the report against the candidate and investigates the warning if the code ships. AppSec reviews the reasoning. |
| Who can approve this release? | ____________________ | Unknown. The release owner checks the team's release policy. |
| Decision and reason | ____________________ | Pending. The release owner records the decision, who made it, and why, then links to the investigation. |

## Next 90 days

| Field | Your plan | Example |
|---|---|---|
| Scope and reason | ____________________ | Include the Importer 2.0 parser, service API, and shipped libraries to cover file handling and what customers receive. |
| Proposed exclusion and evidence | ____________________ | Leave out the prototype only if the build files and dependency list show that none of its code or libraries ship. Still open. |
| Starting point | ____________________ | The last known run was manual. Targets and configurations are unclear. Some decisions are missing from the records. |
| Days 1–30 | ____________________ | Confirm scope, current checks, estimates, and assignments. The release owner checks approval authority immediately. |
| Change and target date | ____________________ | Make parser checks repeatable. Add them to the continuous integration (CI) pipeline during days 31–60. The target is day 60. |
| Owner | ____________________ | The engineering lead owns the change. |
| Assigned to | ____________________ | ______ The engineering lead still needs to assign an engineer. |
| Time needed | ____________________ | Estimate for all 90 days, including setup, review, and maintenance. Engineering 60 hours, application security (AppSec) 24, release coordination and sponsor decisions 12 combined. Total 96 person-hours. |
| Done when | ____________________ | A teammate can verify a CI run for every release candidate and every parser change. The build and analysis records agree on commit, target, and configuration. Each finding links to its reviewer, decision, and rationale. |
| Still to confirm | ____________________ | The build engineer is booked for the first month. Can the release engineer help check packaging? Both day 30 and day 60 are at risk. Take competing priorities to the sponsor. |
| Days 61–90 | ____________________ | Review two releases and compare actual hours with the estimate. If only one ships, reschedule the second review. |
| Plan review | ____________________ | Revisit scope, job settings, and review time on day 90 or sooner if we add a parser. |

**Test both triggers separately.** Push a change to the parser and let CI run a regular build. Then cut a release candidate from that same commit. Look for a separate analyzer run for each build, then compare the release records and parser commits with the job history to catch missed runs.

## Writing breaks

- **45 seconds** · Enter the product, version, one component, a proposed exclusion, and the evidence you'd need.
- **90 seconds** · Start at “Change and target date.” Draft one ticket. Include the change, owner, assignee, target date, effort, acceptance test, and open questions. If a name is missing, note who can confirm it.
- **30 seconds** · Under “Your release,” enter the version, investigator, and next action. Circle any field you can't fill in. Who can get someone assigned?

## Reference for the planning discussion

The worksheet covers one change. A full plan needs more than the example ticket.

**Check the edition.** Section 5 groups measures into 9 categories in 2016 and describes 25 processes in 2024. The same Russian verb that expressed a recommendation in 2016 (§ 4.2) expresses a requirement for conformity in 2024 (§ 4.7).

| Russian national standard 56939-2024 | What to keep |
|---|---|
| Scope · §§ 5.1.2.5, 5.1.3.5 | Identify the software covered, including relevant versions and components. Explain the selection. |
| Periodic process assessment · §§ 5.1.2.1, 5.1.3.1 | List implemented and unimplemented processes. For the processes in use, record both adequacy and conformity against this standard, other applicable secure development standards, and the tools and technologies in use. |
| Periodic resource review · §§ 5.1.2.2, 5.1.3.2 | Keep the results of the review. Estimates of staffing and material resources for each current or planned process are optional. |
| Process development plan · §§ 5.1.2.3, 5.1.3.3 | Use both reviews to sequence adoption by priority and available resources. Include planned organizational and staffing changes, tool purchases, and training costs. The team still needs prices for tools, infrastructure, and outside training. |
| Implementation plan · §§ 5.1.2.4, 5.1.3.4 | Use both reviews to set goals, stages, and dates. List required resources and identify the employees responsible for implementation. |

**NIST SSDF 1.1, PO.2.1.** Create roles and adjust responsibilities as needed across the entire software development life cycle. Review both periodically and update them as needed. A role list can help identify responsible employees. It doesn't supply the implementation schedule.

**OWASP SAMM, Strategy and Metrics, G-SM-A-2.** Publish a unified strategy for application security. Align the plan and budget for the next 1–3 years with business priorities and risk tolerance. Set measurable milestones and get support from stakeholders and development teams. A roadmap can supply budget and milestones. The 90-day exercise covers one change and doesn't establish conformity with the standard.
