# Our analyzer flagged the parser. Who investigates before we ship?

## 01. Our analyzer flagged the parser. Who investigates before we ship?
Time: 0:00–0:40  
Part: Can we ship?  
Type: Opening ticket

On screen:

Our analyzer flagged the parser. Who investigates before we ship?  
Friday's release  
Possible memory error in the C++ parser  
Assigned to ______  

Visual: Use a wide ticket with the question as its heading. Set the warning in a single outlined row. Reveal the empty assignment line as the call goes quiet.

Speech:

It's Friday afternoon. Your static analyzer flags a possible memory error in a C plus plus parser. You're about to ship, and somebody on the release call pastes the warning into the release ticket and asks, “Can we still ship today?”

The line goes quiet. Then a developer says, “Yeah, I can take a look.” Great. Would you put that person's name on the ticket right now?

I'd give them a second to finish that thought. “I can take a look Monday morning.” That's a pretty big difference if you're the one trying to get a release out the door.

Source: teaching example

## 02. What did you just hear?
Time: 0:40–1:18  
Part: Can we ship?  
Type: Conversation

On screen:

Developer   “What did the tool flag?”  
Security   “Do we ship that code?”  
Release owner   “Is there time for a fix?”  

Visual: Stagger three speech bubbles down the page. Put each role above its bubble. Bring in one voice at a time and leave all three visible.

Speech:

I made this team up, but you might recognize the conversation. They make a tool that imports engineering files, and the warning came from a run somebody started by hand.

The developer wants to see exactly where the analyzer thinks something could go wrong. Meanwhile, the security engineer's looking at the release branch. The person running the call is already trying to figure out how long a fix would take and who'd be around to test it. We're talking about a fix before we've even established whether there's a bug in the code we're shipping.

Source: teaching example

## 03. Two jobs on the same page
Time: 1:18–1:58  
Part: Can we ship?  
Type: Split worksheet

On screen:

Friday's release  
Who can investigate today?  

Next 90 days  
How will we check the next build?  

Teaching example  

Visual: Stack two equal paper strips. Reveal the lower strip when the speaker turns to the next build. Place the example label beside the time horizon.

Speech:

Open the worksheet, and pick a release ticket where somebody had to look into a warning. An old one's fine. No ticket handy? Pretend Friday's parser warning just landed on your team.

At the top, under “Your release,” there's room for what you need to know to make a call. Our example's on the right. Down below, you'll draft a change that could save you some trouble the next time a warning comes in.

I've given our team ninety days for that work. That's just for this exercise. We can start planning even while Friday's release is up in the air.

Source: teaching example

## 04. Which parser are we talking about?
Time: 1:58–2:40  
Part: What's in the build?  
Type: Component diagram

On screen:

Importer 2.0  
C++ parser  
Service API  
Libraries we ship  
Release candidate  ?  

Visual: Enclose the three components in a frame labeled with the product version. Outside it, draw a package with a dotted connector to the parser. Keep the question mark visible.

Speech:

We're getting ready to ship version two point zero of the importer. The parser reads the files. There's also a small service with an A P I, and we ship some third-party libraries with the product. I'd include all of those in the plan because we need to account for what handles those files and what goes out to customers.

The developer sends you a link to the parser in the repository. You click it, and it takes you to the latest revision. You recognize the file name. How would you tell whether you're looking at the same revision that went into the release candidate?

Source: teaching example

## 05. Can you match the run to the build?
Time: 2:40–3:21  
Part: What's in the build?  
Type: Log excerpt

On screen:

Release build     commit ?   target ?   configuration ?  
Analyzer run      commit ?   target ?   configuration ?  

Visual: Use two aligned monospace lines. Box both commit fields together, then highlight the pairs to their right. Question marks mean the comparison is still open.

Speech:

Start with the build record. Which commit did we build from? Now pull up the analyzer report. Do the commits match?

Even if they do, we might be able to turn support for a file format on or off at build time. The analyzer could be looking at a function that never gets compiled into Friday's build.

The build job in our continuous integration system, or C I, tells us which target and configuration we used. Compare those with what the analyzer checked and note any differences in the ticket. For this manual run, we may have to ask the person who ran it.

Source: teaching example

## 06. Can we leave the prototype out?
Time: 3:21–4:02  
Part: What's in the build?  
Type: Decision diagram

On screen:

Old prototype  
Any code or dependencies in this build?  
Yes or unknown   Keep checking  
No   Show why we can leave it out  

Visual: Draw a folder above a fork. Keep the left branch outlined while the answer is unknown. Show a document icon at the end of the right branch.

Speech:

There's a folder in the repository called “prototype.” Nobody's run that old program in ages. Would you leave it out?

What if we still pull in a library from that folder when we package the importer? We'd miss it if we crossed the whole folder off the list. I'd check the build files and the list of dependencies we ship. If nothing from that folder ships, I'll link to those records so the next person can see why we left it out. Until then, the question stays open.

What's the first thing you'd be tempted to leave out of your product?

Source: teaching example

## 07. Where would you draw the line?
Time: 4:02–4:57  
Part: What's in the build?  
Type: Writing prompt

On screen:

45 seconds  
Product and version ______  
Component ______  
Proposed exclusion ______  
What would justify it? ______  

Visual: Show all fields at once. Start an unnumbered progress bar with the pause. Keep the fields stationary until the cut.

Speech:

Take forty-five seconds. Write down your product, version, and one component. Pick something you'd leave out. What evidence would you need to justify that choice?
[pause 45]

Source: teaching example

## 08. What can we recover from the last run?
Time: 4:57–5:33  
Part: Who takes the warning?  
Type: Status table

On screen:

Importer 2.0 | What we know  
Last known run | Started manually  
Targets and configurations | Unclear  
Past decisions | Some records missing  

Visual: Use a two-column table with a header and three rows. Underline the two gaps as the speaker differentiates them.

Speech:

If you wrote “I need to ask the build engineer,” keep that note. On the importer team, the last run we know about was manual. We've got the warning in the ticket, but we can't tell which targets and configurations the analyzer checked. Some of the earlier decisions are missing from the records, too.

There's a difference between “nobody reviewed this” and “I can't find the review.” Let's ask whoever ran the check to pull up the original report. They may have saved the details somewhere we haven't looked yet.

Source: teaching example

## 09. Who can take it today?
Time: 5:33–6:11  
Part: Who takes the warning?  
Type: Ticket

On screen:

Investigator   Unassigned  
Time available   Unknown  
First step   Match the report to the candidate  
Report back by   ______  

Visual: Crop the opening ticket to its assignment area. Add the first step, leaving the time fields visibly unresolved.

Speech:

Remember the developer who offered to take a look on Monday? Here's what I'd ask them. “Could you check today whether this warning applies to the build we're about to ship? When could you get back to us, even if you're still working on it?”

Even “I'm still trying to find the build settings” would help. I'm asking for a time when we'll hear what they've learned. We can get them help with the settings. A fix might take a lot longer. Until somebody agrees to investigate and makes time for it, the assignment stays open.

Source: teaching example

## 10. What would change your mind?
Time: 6:11–6:46  
Part: Who takes the warning?  
Type: Review note

On screen:

Application security (AppSec)  
What makes the warning credible?  
What would rule it out for this build?  
What's still unknown?  

Visual: Place the role on the tab of a paper note. Reveal the questions in pairs, with the last one on a separate line below a rule.

Speech:

Suppose an engineer tells us, “I don't think we build that part.” I'd bring someone from application security, or App Sec, into that conversation. Together they can agree on what would settle the question.

If we're relying on a build setting to rule this out, can we show which setting the release job actually used? Save that setting with the build record. If the code is in the build, the engineer still needs to investigate the warning itself. App Sec can review the engineer's reasoning either way.

Source: teaching example

## 11. Who can make the call?
Time: 6:46–7:21  
Part: Who takes the warning?  
Type: Policy and ticket

On screen:

Release policy  
Who can approve this release?  

Release ticket  
Decision, reason, approver, investigation link  
Recorded by the release owner  

Visual: Put a policy document on the left and a ticket on the right. Connect the authority question to the approver field with a thin line. Leave both unsigned.

Speech:

You might hear, “Security looked at it. We're good.” What did security actually tell us? Maybe they agreed that the engineer checked the right build. That's a long way from authorizing a release.

In our example, the release owner looks up who has that authority under the team's policy. Once that person makes the call, the release owner records the decision in the ticket, along with the reason, the approver, and a link to the investigation. We haven't seen the policy yet, so the approver's still an open question.

Source: teaching example

## 12. What if everyone's booked?
Time: 7:21–7:53  
Part: Who takes the warning?  
Type: Callout

On screen:

“Which work can we move?”  
Sponsor   Resolve competing priorities  
Engineering lead   Confirm who's available  

Visual: Set the question in large type over two small role labels. Reveal the sponsor first, then the engineering lead. Do not show a completed assignment.

Speech:

Where does that leave us if Monday really is the earliest anyone can take this? The engineering lead brings the conflict to the project sponsor. “We can pull somebody off the importer's other release work, or we can come back to this Monday. Which work can we move?”

If the sponsor frees somebody up, the lead confirms when they can start. If not, the lead tells the release owner, “We can't look at this until Monday.” Now whoever makes the call knows what they'd be shipping without.

Source: teaching example

## 13. Why look at the process?
Time: 7:53–8:27  
Part: What does the standard ask for?  
Type: Paired questions

On screen:

Russian national standard 56939-2024  
§ 5.1   Planning  

Is this build ready?  
Could we repeat the check?  

Visual: Set the standard and section as a small reference above the two questions. Fade in the second question beside the first. Keep both at equal weight.

Speech:

We started out asking whether this build is ready. What happens if the person who ran the check goes on vacation? What would they need to leave behind so somebody else could run it again?

Let's use the planning section of the Russian national standard on secure software development. We don't know whether this team has to follow it. That depends on the requirements that apply to the project, including any contractual commitments. For this exercise, we'll assume the whole planning section applies.

Source: Russian national standard 56939-2024, 4.14, 4.15, 5.1.1, teaching example

## 14. Which edition did the checklist come from?
Time: 8:27–9:03  
Part: What does the standard ask for?  
Type: Comparison table

On screen:

Edition | Section 5 | Same Russian verb  
2016 | 9 groups of measures | Recommendation (§ 4.2)  
2024 | 25 processes | Requirement (§ 4.7)  

Visual: Align the editions in two rows. Emphasize the middle column first, then outline the last column. Use words as well as color for the distinction.

Speech:

You're reading a translated checklist, and one item says you “should” do something. Before you decide you can skip that step, find out which edition the translation came from.

The twenty sixteen edition grouped the measures into nine categories. The twenty twenty-four edition describes twenty-five processes. You have to compare the actual work to see what's new.

Even the wording can trip you up. One Russian verb that signaled a recommendation in the old edition now expresses a requirement for conformity. In the newer edition, I'd translate that verb as “must.”

Source: Russian national standard 56939-2016, 4.2, 5.1–5.9, Russian national standard 56939-2024, 4.7, 4.8, 5.1–5.25, teaching example

## 15. How would we show it?
Time: 9:03–9:37  
Part: What does the standard ask for?  
Type: Annotated excerpt

On screen:

Planning  
Goal   Have the resources we need  
Requirement   Review resource needs periodically  
Evidence   May include estimates by process  

Visual: Stack three lines below the heading. Circle “periodically” first. Underline “May include” only on the evidence line. Use no quotation marks around the paraphrase.

Speech:

How many hours do we need from the build engineer? That estimate can change. One goal of planning is to make sure we have the resources to do the work.

The standard requires us to review those needs periodically. The record of that review can include staffing estimates for each process. We get to choose whether to include those estimates. We still have to do the review. A total at the bottom of a spreadsheet tells you very little about how we got there.

Source: Russian national standard 56939-2024, 4.7–4.11, 5.1.1.1, 5.1.2.2, 5.1.3.2, teaching example

## 16. What should a teammate be able to find?
Time: 9:37–10:17  
Part: What does the standard ask for?  
Type: Five paired cards

On screen:

Scope / Components and reasons  
Periodic process assessment / What's in place, what's missing  
Periodic resource review / What we need  
Process development plan / Priorities and rollout order  
Implementation plan / Who does what, when, and with what resources  

Visual: Show five paired cards. Highlight scope first. Group the two reviews together, then highlight both plans. Use a shared bracket to show that each plan draws on both reviews.

Speech:

Scope is one of five planning requirements. For the importer, we already have a list of components and a reason for including them.

Now look at how the team works. Which processes are in place? What's missing? For the ones in use, record how well they meet our needs and whether they conform. Both judgments depend on the standards that apply and the tools and technologies we use.

We revisit that assessment regularly. Together with the resource review, it shapes two plans. The process development plan tells us what to tackle first. The implementation plan spells out how we'll get it done.

Source: Russian national standard 56939-2024, 5.1.2.1–5.1.2.5, 5.1.3.1–5.1.3.5, teaching example

## 17. Where would you look first?
Time: 10:17–10:54  
Part: What does the standard ask for?  
Type: Tracker sketch

On screen:

Release ticket  
Build record   Analyzer report  
Planning task  
Scope and rationale   Process assessment   Resource review  
Process development plan   Implementation plan  

Visual: Show two offset ticket outlines with underlined link labels below each heading. Highlight the analyzer report, then the process assessment. No status icons.

Speech:

I'd keep both plans in the team's issue tracker. The standard allows that. We don't need five separate files, and saved logs and tool output can count as evidence for what they actually show.

Once we find that original report, we can link to it from Friday's ticket. If you can't tell what the analyzer checked, you've found a specific gap to record in the process assessment. That's one observation about one check. Even a perfect report on the parser couldn't tell you which other processes the team has put in place.

Source: Russian national standard 56939-2024, 4.11, 5.1.3.1–5.1.3.5, teaching example

## 18. Which change comes first?
Time: 10:54–11:31  
Part: What can we commit to?  
Type: Priority list

On screen:

Process development plan (excerpt)  
First   Make parser checks repeatable  
Save the build settings for each run  
Agree on how to review findings  
Next   Consider expanding to the rest of the repository  

Visual: Put the first priority and its two steps above a divider. Keep the possible expansion below it in lighter type.

Speech:

In the planning meeting, somebody's bound to ask, “Why don't we just turn on the analyzer for the whole repository?”

Suppose it works beautifully. Tomorrow morning you have a much longer list of warnings, and you still can't tell which ones matter for Friday's build.

That's why I'd give the parser priority in the process development plan. We can start by saving the settings for each run and walking through a finding together. Before we expand to the rest of the repository, we need to know who's going to review all those warnings.

Source: Russian national standard 56939-2024, 5.1.2.3, 5.1.3.1–5.1.3.3, teaching example

## 19. What can we put on the calendar?
Time: 11:31–12:12  
Part: What can we commit to?  
Type: Linked tickets

On screen:

Process development plan (excerpt)  
Repeatable parser checks  

Implementation plan (draft)  
CI setup by day 60  
Every release candidate and every parser change  
Owner   Engineering lead  
Assigned to   Pending confirmation by the engineering lead  
Review two releases during days 61–90  

Visual: Link the priority on the left to a draft task on the right. Keep the two dates next to their respective stages. Highlight the open assignment last.

Speech:

How do we make the check repeatable? Our draft implementation plan breaks the work into stages. By day sixty, we want C I to run it on every release candidate and whenever the parser changes. We'll review two releases during days sixty-one through ninety.

We'll need time from engineering and App Sec, plus enough capacity on the build machines. The engineering lead owns the change and still needs to assign an engineer. A link to Friday's report would help that engineer see what's missing. Before agreeing to the date, they're probably going to ask, “What else am I signing up for?”

Source: Russian national standard 56939-2024, 5.1.2.3–5.1.2.4, 5.1.3.3–5.1.3.4, teaching example

## 20. How much work are we estimating?
Time: 12:12–12:48  
Part: What can we commit to?  
Type: Effort table

On screen:

Sample 90-day estimate  
Work | Person-hours  
Engineering | 60  
AppSec | 24  
Release coordination and sponsor decisions combined | 12  
Total | 96  

Visual: Set the period above a two-column table. Right-align hours in four body rows. Bracket the combined allocation as one line. Reveal the total last.

Speech:

Here's my estimate for the whole ninety days. I made these numbers up for the exercise. I'd budget sixty hours for engineering, twenty-four for App Sec, and twelve to split between coordinating the release and getting decisions from the sponsor. That comes to ninety-six person-hours.

If I asked you to sign off on that estimate, you might push back. “Do those sixty hours cover just the setup, or did you also budget time to go through the warnings?” Look at how much work is still left after the first successful run.

Source: teaching example

## 21. What happens after setup?
Time: 12:48–13:30  
Part: What can we commit to?  
Type: Calendar sketch

On screen:

Setup  
Review findings  
Maintain the job  
Train a teammate  

Separate estimates   Tools, infrastructure, extra training  

Visual: Use a short setup block followed by recurring blocks for review and maintenance. Put training on its own row and the separate estimates below the calendar. No numeric scale.

Speech:

The morning after the first run, the developer who knows the parser is helping someone else interpret a warning. A build setting changes and somebody has to update the job. Both people are doing work we'd miss if we stopped counting as soon as the job ran.

I meant those sixty hours to cover setup, review, and maintenance. We'll have to see whether that's realistic. App Sec needs time to walk a teammate through a finding, too. If we need a tool license, more build machines, or outside training, those costs are separate. We don't have prices yet, and we'll need them before we commit.

Source: teaching example

## 22. When can the build engineer help?
Time: 13:30–14:09  
Part: What can we commit to?  
Type: Scheduling question

On screen:

“I'm booked for the first month.”  

Which date would you double-check?  
Day 30   Scope and estimates  
Day 60   CI integration  

Visual: Set the quote on a calendar page. Place two date tabs under the question. Leave both unmarked until the speaker gives a reason to check the earlier one.

Speech:

Now the build engineer says, “I'm booked for the first month.” Which date would you double-check? Day thirty, when we want to agree on scope and estimates, or day sixty, when we want the check running in C I?

My first thought was day sixty. That's when I need the job to work. But remember the old prototype? If the build engineer's the only person who can explain which libraries get packaged, we may have trouble even agreeing on what to include. We could be stuck well before we touch the job. I'd check that earlier date first.

Source: teaching example

## 23. What would make the date credible?
Time: 14:09–14:51  
Part: What can we commit to?  
Type: Planning note

On screen:

Needed now   Confirm what ships  
Possible backup for packaging   Release engineer  
At risk   Day 30 scope decision and day 60 CI setup  

Visual: Pin the proposed backup beneath the immediate need. Draw an open checkbox next to the last line. Keep the backup visibly tentative.

Speech:

Can someone else walk us through the packaging step? Maybe the release engineer can show us whether we ship anything from the prototype. If so, let's book that time and include it in the estimate. That gets us through the scope discussion. It still leaves a question for the next month. Who can help if the packaging step changes?

If we can't get help, the sponsor needs to know that both dates are at risk and why. Day sixty stays a target until we know who's available. We could be right about every hour in the estimate and still be wrong about the date.

Source: teaching example

## 24. Days 1–30. What do we know?
Time: 14:51–15:29  
Part: Write the first ticket  
Type: Worksheet excerpt

On screen:

Today   Release owner checks who can approve Friday's release  
Sample timeline   Days 1–30  
Scope   Importer 2.0 and shipped components  
Last known run   Manual  
Targets and configurations unclear  
Some decisions missing from the records  
Confirm   Resources and assignments  

Visual: Use a clipped copy of the worksheet. Put the date strip across the top. Underline the provisional items in the last line as the sponsor comes up.

Speech:

For days one through thirty of our example, the engineering lead and App Sec sit down with the report and build records for version two point zero. They compare the components we ship with what the report tells us about targets and configurations. Anything they can't verify goes on the list of open questions.

The sponsor gets that list along with the estimate, so we can work out who's available and when. One question can't wait until day thirty. The release owner checks the policy today to find out who can approve Friday's release.

Source: teaching example

## 25. Days 31–60. How will we test the job?
Time: 15:29–16:13  
Part: Write the first ticket  
Type: Proposed log

On screen:

Days 31–60   Proposed CI check  
Triggers   Every release candidate and every parser change  
Build      commit, target, configuration  
Analysis   commit, target, configuration, run link  
Each finding   reviewer, decision, rationale  

Visual: Set the period and proposal label above a monospaced block. Reveal each row as a field specification. Use no fabricated values or success marks.

Speech:

During days thirty-one through sixty, the engineer adds the parser check to C I. How do we test it? Push a change to the parser and let C I run a regular build. Then cut a release candidate from that same commit. We should see a separate analyzer run for each one. If we only try a build where both happen together, a missing trigger could go unnoticed.

Compare release records and parser commits with the job history. Did C I miss any runs? For each test, follow the link to the run. Compare the commit, target, and configuration in the report with the build record. Can a teammate open each finding, see who reviewed it, and find the decision and the reason behind it?

Source: teaching example

## 26. Days 61–90. Did it work twice?
Time: 16:13–16:50  
Part: Write the first ticket  
Type: Review grid

On screen:

Days 61–90   Two planned releases  
Release | Right build checked? | Decisions recorded? | Enough time?  
First | Open | Open | Open  
Second | Open | Open | Open  

Visual: Give each release its own row. Label all cells as open. Outline the second row with a dashed border when the speaker discusses a missing release.

Speech:

We plan to review two releases during days sixty-one through ninety. The release owner brings the tickets, and we follow the links from each build to the decisions. Then we ask the people who reviewed the warnings how much time they actually spent. Did they have to drop other work to get it done?

What if we only shipped once? I'd review the release we have, mark the second review as pending, and set a new date. If we had to chase down a report, we can fix that before we try again.

Source: teaching example

## 27. What counts as done?
Time: 16:50–17:20  
Part: Write the first ticket  
Type: Task ticket

On screen:

Set up parser checks in CI by day 60  
Owner   Engineering lead  
Assigned to   Pending confirmation by the engineering lead  
Done when a teammate can verify  
• Both triggers start a run  
• Each report matches its build  
• Each finding has a reviewer, a decision, and a reason  
Still to confirm   Build engineer's availability  

Visual: Show a compact ticket with a bold task line. Box the acceptance test. Reveal the scheduling question at the bottom. Keep the date visible.

Speech:

Now draft a ticket for your own product. On the worksheet, find “Next ninety days” and start at “Change and target date.” Pick a change and set the date. Who owns it? Who'll do the work? If you're still waiting on a name, write down who can confirm it.

Estimate the time you'll need and give a teammate a way to check the result. In our example, a green check mark next to one build wouldn't tell us whether both triggers work.

Source: teaching example

## 28. Write your ticket
Time: 17:20–18:10  
Part: Write the first ticket  
Type: Writing prompt

On screen:

90 seconds   One ticket  
Change ______  
Owner ______   Assigned to ______  
Target date ______  
Time needed ______  
Done when ______  
Still to confirm ______  

Visual: Start a continuous bar at 17:25 after the spoken prompt. Show all fields from the start. At 18:10 cut silently to the next layout with the bar halfway across.

Speech:

You've got ninety seconds. Start with the change you want to make.
[pause 90]

Source: teaching example

## 29. Could a teammate check it?
Time: 18:10–19:00  
Part: Write the first ticket  
Type: Worksheet close-up

On screen:

Change ______  
Owner ______   Assigned to ______  
Target date ______  
Time needed ______  

Done when ______  
Still to confirm ______  

Visual: Continue the same silent writing interval for its remaining 45 seconds. Keep the first four rows fixed and enlarge the last two. End the bar at 18:55. Speak only after it ends.

Speech:

Which ticket fields could you fill in from your team's list of roles?

Source: teaching example

## 30. Can we reuse a list of roles?
Time: 19:00–19:41  
Part: What transfers from SSDF and SAMM?  
Type: Comparison table

On screen:

Partial match  
NIST SSDF 1.1 • PO.2.1 | Create roles and adjust responsibilities as needed across the entire software development life cycle. Review both periodically and update as needed.  
Russian national standard • § 5.1.3.4 | Identify employees responsible for implementation.  

Visual: Show two rows with the source on the left and its focus on the right. Highlight “responsibilities” and “responsible” together. Keep the partial match label above the rows.

Speech:

Your team might already use the Secure Software Development Framework from Nist. Version one point one of the S S D F calls for creating roles and adjusting responsibilities as needed to cover the whole development life cycle. You review both periodically and update them as things change.

On our team, the engineering lead owns changes to build jobs. That tells us who to ask about the parser check. The Russian national standard calls for information about the employees responsible for implementation. We know which role to look for, but we still need the name of the engineer who'll change the job.

Source: https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf#page=15, Russian national standard 56939-2024, 5.1.3.4, teaching example

## 31. Try covering up the rest of the ticket
Time: 19:41–20:25  
Part: What transfers from SSDF and SAMM?  
Type: Reveal

On screen:

Engineering lead   Owns integration  
Assigned to   ?  

Goal   Repeatable parser checks  
CI setup   By day 60  
Review two releases   Days 61–90  
Resources   Staff time and build capacity  

Visual: Show only the top two lines. Unmask the lower block as the speaker tests the role list. Keep the question mark on the engineer line.

Speech:

Cover up everything except the roles on your ticket. I'm filling in for you tomorrow. Can I tell when the check will be running or whether the build engineer has time to help?

Now uncover the rest. On our draft, day sixty is the target for getting the job running. The two release reviews come later, during days sixty-one through ninety. Those dates came from our planning conversation. The implementation plan has to show the goal, the stages, the schedule, and the resources, too. A list of roles can't tell us all that. That's the limit of the comparison with this particular task in the S S D F.

Source: https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf#page=15, Russian national standard 56939-2024, 5.1.3.4, teaching example

## 32. Can we reuse a roadmap?
Time: 20:25–21:07  
Part: What transfers from SSDF and SAMM?  
Type: Roadmap

On screen:

Partial match  
OWASP SAMM • Strategy and Metrics • G-SM-A-2  
Publish a unified strategy for application security  
1–3 years • Budget and measurable milestones  

Russian national standard • §§ 5.1.2.3 and 5.1.3.3  
Process development plan based on the process assessment and resource review  

Visual: Show a roadmap above a separate strip for the process development plan. Highlight the budget and milestones, then the two inputs to the plan.

Speech:

What if you already have a roadmap? If you use oh wasps Software Assurance Maturity Model, or Sam, look at the Strategy and Metrics practice. One activity calls for publishing a unified strategy for application security. You may already have money set aside for build work and a milestone for getting the checks running.

I'd reuse that work. But can we explain why the parser comes first? The process assessment tells us what's missing from the reports. The resource review tells us how much time the team can spare. We need both to justify the order in our process development plan. The roadmap alone doesn't establish compliance.

Source: https://owaspsamm.org/about/, https://owaspsamm.org/model/governance/strategy-and-metrics/, https://owaspsamm.org/model/governance/strategy-and-metrics/stream-a/, Russian national standard 56939-2024, 5.1.2.3, 5.1.3.1–5.1.3.3, teaching example

## 33. Back on the call
Time: 21:07–21:40  
Part: Hand it to a teammate  
Type: Friday ticket

On screen:

Friday's release   Importer 2.0  
Analyzer warning   Open  
Code in candidate?   Unknown  
Investigator   Unassigned  
Release decision   Pending  

Visual: Return to the ticket from the opening. Add the product version. Keep the unknown build match and unassigned investigator prominent. Leave the decision row neutral.

Speech:

Back on Friday's call, somebody asks, “So who's looking into that warning?” After all that planning for version two point zero, do we have an answer?

We know who's responsible for getting the check into C I. We still don't know who's looking into today's warning. If I copy the owner from the planning ticket, I've just volunteered the engineering lead to investigate without asking if they're free. Look at the two halves of your worksheet. Can you tell those jobs apart?

Source: teaching example

## 34. Can you find the next step?
Time: 21:40–22:29  
Part: Hand it to a teammate  
Type: Writing prompt

On screen:

30 seconds   Your release  
Product and version ______  
Investigator ______  
Next action ______  
Circle any blank field. Who can help fill it in?  

Visual: Show a blank crop of the “Your release” column. Draw an unnumbered progress bar for the pause. Leave the fields on screen until the full interval ends.

Speech:

Go back to the warning you picked at the start. In the “Your release” column, write down the version, who's investigating, and what they'll do next. Circle any field you can't fill in. If there's no name, note who you'll ask to get someone assigned. Take thirty seconds.
[pause 30]

Source: teaching example

## 35. What if there's no name?
Time: 22:29–22:59  
Part: Hand it to a teammate  
Type: Handoff note

On screen:

To the engineering lead  
“Who can compare the report with the release build today? When can we expect an update?”  

Visual: Show a single unsent note. Underline the recipient, then the request for an update. Do not add a reply.

Speech:

In our example, I circled the empty field for the investigator. Here's my question for the engineering lead. “Who can compare the report with the release build today? When can we expect an update?”

If you circled the empty version field instead, start with the person who cut the build. Ask them for the build record. Now the person who picks up the ticket knows where to start, even if you're already gone for the weekend.

Source: teaching example

## 36. When should we revisit the plan?
Time: 22:59–23:27  
Part: Hand it to a teammate  
Type: Calendar and change note

On screen:

Review on day 90  
Reopen sooner if we add a parser  
Check scope, job settings, and review time  

Visual: Put a single date tile next to a file tab labeled with the earlier trigger. Unfold a shared checklist beneath them.

Speech:

Let's schedule a review for day ninety. If we add a parser before then, we'll need to move that review up. The job could easily keep checking the original parser with the right settings on every release build, while the new one never gets checked at all.

Compare the component list with the settings in the build job. Ask the people reviewing the findings whether they still have enough time.

Source: teaching example

## 37. Who knows what happens next?
Time: 23:27–24:00  
Part: Hand it to a teammate  
Type: Closing question

On screen:

Show “Your release” to someone who missed the call.  
Can they tell what happens next?  

Visual: Slide the Friday ticket out of frame, leaving only its outline. Place the handoff instruction inside it. Reveal the final question in larger type and hold through the last word.

Speech:

Remember that offer to take a look Monday morning? Our team still needs someone today. We don't know whether that code ships or whether there's a bug. The release decision's open.

Show your notes to a teammate who missed the call, and resist the urge to explain them. Just ask, “What happens next?” Can they tell who's investigating and what that person will check first? If nobody's assigned, can they tell who to ask? And who can approve this release?

Source: teaching example
