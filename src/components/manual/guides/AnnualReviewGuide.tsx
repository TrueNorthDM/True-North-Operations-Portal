// The Annual review guide (owner, 4 November 2026; rewritten for the workflow
// of 10 November 2026, and for the change of 4 December 2026: nobody approves
// by hand, the person's agreement approves the review;
// docs/annual-review/01-workflow-2026-11.md): a tutorial
// for the person doing their review, then the parts for reviewers, for people
// with two reviewers, for the VP of Operations, the CISO and HR, and the
// 6-month check-in. Written from the built screens (components/review,
// lib/review, app/(app)/human-resources). The pictures are those screens with
// made-up data.

import { partId } from '@/lib/manual/page-help'
import Link from 'next/link'
import { GuideHeader, Picture, Step, Tip } from '../GuideParts'
import { SectionVideo } from '../GuideVideos'
import {
  GoalsPicture, PastGoalsPicture, PrioritiesPicture, ReviewCardPicture, ReviewListPicture, ReviewPagePicture, StartCyclePicture,
} from './ReviewPictures'

const DISPLAY = 'font-(family-name:--font-display)'

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // The anchor the floating guide's Jump to goes to (lib/manual/page-help.ts).
    <div id={partId(title)} className="flex flex-col gap-1.5 pt-2 border-t border-[var(--panel-border)] scroll-mt-2">
      <h2 className={`m-0 pt-4 ${DISPLAY} font-black text-[21px] text-tn-ink`}>{title}</h2>
      <p className="m-0 text-[14.5px] leading-[1.6] text-foreground">{children}</p>
      <SectionVideo section={title} />
    </div>
  )
}

export function AnnualReviewGuide() {
  return (
    <div className="flex flex-col gap-7">
      <GuideHeader eyebrow="People" title="Annual review" minutes={12}>
        Once a year you look back at your year and agree your goals for the next one with the person you report to: your Team Leader or, if you have none, the person you report to in the Directory. The VP of Operations starts it in November and every step has its date, all approved by mid-December: your self-review, their review, a meeting where you both write notes, and the finished review they send you to read and agree. Your agreement approves it. Six months later there is a check-in on the goals. Everything lives in People, Human Resources.
      </GuideHeader>

      <Part title="Your self-review">Steps 1 to 9 walk through your own review, from the day it opens to the PDF.</Part>

      <Step n={1} title="Know when it opens" picture={<Picture caption="Your review card, on Human Resources and on Home."><ReviewCardPicture state="progress" /></Picture>}>
        <p className="m-0">Everyone&apos;s self-review opens the day the VP of Operations starts the reviews. You get an email and a row in <strong>Needs you</strong> on Home: <strong>Write your self-review</strong>, with its due date, about two weeks later.</p>
        <p className="m-0">Reminders come 3 days before, the day before and on the due day, by email and in Needs you.</p>
      </Step>

      <Step n={2} title="Open your review" picture={<Picture caption="The top of your review: who you are, and the four steps." height={520}><ReviewPagePicture step="self" /></Picture>}>
        <p className="m-0">Click <strong>Start your self-review</strong> (later, <strong>Continue</strong>) on the card. The top shows your position, team, who reviews you and your date of hire, from the Directory, and the four steps with their dates. On a wide screen, <strong>In this review</strong> on the left lists the sections with how far each one is; click one to jump to it.</p>
        <p className="m-0">Everything saves as you type: the time of the last save shows at the top right. You can stop and come back any time before you submit.</p>
      </Step>

      <Step n={3} title="Mark how last year's goals went" picture={<Picture caption="Last year's goals, marked one by one."><PastGoalsPicture /></Picture>}>
        <p className="m-0">Under <strong>Your 2026 goals: how they went</strong>, pick <strong>Met</strong>, <strong>Partly met</strong>, <strong>Not met</strong> or <strong>No longer relevant</strong> for each goal, and say why in a sentence. Both are needed: the self-review cannot be submitted until every goal has how it went and why. A goal added after you sent it can still be marked until the meeting. The goals themselves cannot be changed: that year is closed.</p>
        <p className="m-0">In the first year, these goals were read from last year&apos;s file. Click <strong>Open the 2025 review</strong> to see the file beside the form and check them.</p>
      </Step>

      <Step n={4} title="Answer the sections">
        <p className="m-0">Three sections, each question with a short hint under it:</p>
        <ul className="m-0 pl-5 flex flex-col gap-1">
          <li><strong>Job Description</strong>: current responsibilities, initial role expectations, role alignment and success indicators. If you had a review last year, <strong>Copy from your 2025 review</strong> fills it in to change; <strong>Undo</strong> takes it back.</li>
          <li><strong>Self-Evaluation</strong>: strengths, accomplishments, challenges, areas for improvement, development plan and support needed.</li>
          <li><strong>Feedback and Suggestions</strong>: company improvements and additional comments.</li>
        </ul>
        <p className="m-0"><strong>Manager&apos;s Feedback</strong> is locked: the person you report to writes it, and you read it at the meeting step.</p>
        <p className="m-0">After <strong>Self-Evaluation</strong>, <strong>Expected in the year that didn&apos;t happen</strong> keeps anything planned or promised in the year that did not happen, a goal or not, so it is not lost. <strong>Add something expected</strong>, say what it was, connect it to one of the year&apos;s goals or leave it as <strong>Not a goal: something else</strong>, what it depended on, and whether it is <strong>Still wanted</strong> or <strong>No longer needed</strong>. A goal you marked Not met or Partly met is offered there with <strong>Add it to the list</strong>. An item still wanted can become a goal for next year (optional), and comes back at the 6-month check-in.</p>
        <p className="m-0"><strong>Questions for the meeting</strong> has a box for you and one for each reviewer: write what you want to talk about, so both of you can prepare. Your reviewer reads yours as they write your review, and you read theirs once they save it. Each box stays open until the meeting.</p>
      </Step>

      <Step n={5} title="Propose your goals for next year" picture={<Picture caption="The priorities, and a goal being written." height={760}><GoalsPicture /></Picture>}>
        <p className="m-0">The goals open when the CISO&apos;s <strong>Company Priorities</strong> and the <strong>VP of Operations&apos; priorities</strong> are ready, in the first days. Until then the section says so, and the look back at the year is yours to write.</p>
        <p className="m-0">Read the priorities first: your goals should be built on them, and on your team&apos;s, as much as possible. Under <strong>Your goals for 2027</strong>, click <strong>Add a goal</strong> and fill in <strong>What</strong>, <strong>How it is measured</strong>, <strong>By when</strong> (month and year), the <strong>Term</strong> (6 months or 1 year) and which priority it serves. The bin removes a goal.</p>
      </Step>

      <Step n={6} title="Submit">
        <p className="m-0">The bar at the bottom counts your answers and goals. Click <strong>Submit to</strong> and the name of the person you report to. If a goal of the year still needs how it went or why, the window says so and Submit waits until it is done. It also warns you about empty questions and no goals for next year; <strong>Keep writing</strong> takes you back, <strong>Submit</strong> sends it.</p>
        <p className="m-0">Your part locks once it is sent. If something needs changing, they can send it back to you with a reason, shown at the top of your review.</p>
      </Step>

      <Step n={7} title="The meeting">
        <p className="m-0">The person you report to reads your self-review, may change or add goals, writes their feedback and books a meeting with you. It lands on the Agenda and on your Google Calendars, with a Google Meet link, and the card shows its day and time, in your own time zone.</p>
        <p className="m-0">From then on you can read their <strong>Manager&apos;s Feedback</strong>, and the review has a <strong>Meeting notes</strong> section with two boxes: <strong>Your notes</strong>, which only you write, and theirs, which you read. Write yours during or after the meeting; they save as you type. After the meeting they add their final remarks to their notes and send you the finished review.</p>
        <p className="m-0">After the meeting your reviewer may send the review back to you <strong>for adjustments</strong>: you get an email, a note in the bell and <strong>Adjust your review</strong> in Needs you, with what they wrote. Then you can change three things only: your goals for next year (add one, change one with the pencil, remove one with the bin; a removed goal stays struck through, with <strong>Undo</strong>), your meeting notes and your questions. When you are done, click <strong>Send back to</strong> and their first name at the bottom of the page, with a note if you like: they see each change with the original. They may send it to you again, as often as needed, until they send you the finished review to read and agree.</p>
      </Step>

      <Step n={8} title="Read and agree" picture={<Picture caption="The finished review, sent to you: the notes, the goals and the two buttons." height={640}><ReviewPagePicture step="agree" /></Picture>}>
        <p className="m-0">When they send it, you get an email and the row <strong>Read and agree your review</strong> in Needs you, and the card says <strong>Read and agree</strong>. Nothing in the review changes any more, for either of you. Open it and read the <strong>Meeting notes</strong> (theirs end with their final remarks), the <strong>Agreed goals</strong> and the <strong>Manager&apos;s Feedback</strong>. A goal your manager changed is marked <strong>Changed by</strong>, with <strong>Show the original</strong>; one they added is marked <strong>Added by</strong>.</p>
        <p className="m-0">When you are happy, click <strong>I have read and agree</strong>: that approves your review, at once. If something is not right, click <strong>Send back to</strong> and their name, and say why: the review returns to the meeting step, they read your reason, change what is needed and send it to you again.</p>
      </Step>

      <Step n={9} title="Approved">
        <p className="m-0">The moment you agree, the review locks for good, its PDF is made and HR is told. Needs you shows <strong>Your 2026 review is approved</strong>. <strong>See my review</strong> opens a window that says what happens next: your goals are recorded on your profile and in Human Resources, My reviews; a copy is kept in the company&apos;s Google Drive; and in 6 months there is a check-in on them. <strong>Got it</strong> clears the row.</p>
        <p className="m-0">The agreed goals become <strong>My goals</strong> for the year, to update as you go. See <Link href="/manual/guides/human-resources" className="font-bold text-tn-teal">Human Resources</Link>.</p>
      </Step>

      <Tip title="Are you a Team Leader?">Your self-review starts with <strong>your team&apos;s priorities for 2027</strong>. Write them first with <strong>Add a priority</strong>: there is no approval, and your team sees them in their reviews as soon as you write them. You cannot submit your self-review without at least one, unless your team has nothing to prioritise this year (the same tasks every month, for example): then click <strong>No team priorities this year</strong>, and <strong>Write priorities after all</strong> undoes it.</Tip>

      <Part title="For reviewers">When someone reports to you, you write the review, hold the meeting and send them the finished review. You do not approve it: their agreement does. Each step you owe is a row in your Needs you, and Human Resources, Reviews lists your people with where each one is. The VP of Operations reviews the Team Leaders while the Team Leaders review their teams, in the same weeks.</Part>

      <Step n={10} title="Review and book the meeting" picture={<Picture caption="Jordan reviewing Alex's self-review." height={560}><ReviewPagePicture step="review" /></Picture>}>
        <p className="m-0">Open the row <strong>Review</strong> &hellip; <strong>and book the meeting</strong> in Needs you, or the person in Reviews. Read their answers and their goals. To change a goal, click the pencil beside it; to add one, <strong>Add a goal</strong>. Every change is marked for them, and the original is kept.</p>
        <p className="m-0">Answer <strong>Manager&apos;s Feedback</strong>, then click <strong>Save the review</strong>: your feedback locks, and the person is told by email and in the bell that they can read it. If the self-review is not ready, <strong>Send back to</strong> them with a reason.</p>
        <p className="m-0">Then book the meeting, when you are ready. <strong>Book in the Agenda</strong> opens the New event drawer filled in, on the first time you are both free, with a Google Meet link. The person is told the day and time, in their own time zone. If you booked it elsewhere (another calendar, Zoom, a call), click <strong>Booked elsewhere</strong> and give the day, time and length for the portal&apos;s record only: nobody is notified, since the person already knows. With two reviewers, tick <strong>One meeting with</strong> the other reviewer to make it one meeting for both parts. The 6-month check-in has the same two buttons.</p>
        <p className="m-0">Write your own <strong>Questions for the meeting</strong> in your box: the person sees them when you save the review, and the email tells them you left questions. Add to <strong>Expected in the year that didn&apos;t happen</strong> too, and use <strong>Make it a goal</strong> for what should carry into next year.</p>
      </Step>

      <Step n={11} title="The meeting and the notes" picture={<Picture caption="After the meeting, as Jordan sees it: both sets of notes, and the button to send." height={600}><ReviewPagePicture step="meeting" /></Picture>}>
        <p className="m-0">Under <strong>Meeting notes</strong> there are two boxes. <strong>Your notes and final remarks</strong> is yours; the other is the person&apos;s, which you read and cannot change. Both of you can write during and after the meeting. A goal the meeting changes can still be changed or added now. To move the meeting, use <strong>Book another time</strong>.</p>
        <p className="m-0">After the meeting, the bar at the bottom has three buttons: <strong>Send back to the review</strong>, <strong>Send for adjustments</strong> and <strong>Send to</strong> their first name <strong>to read and agree</strong>. <strong>Send for adjustments</strong> (with a note, if you like) gives the review to the person, who can change only their goals for next year, their meeting notes and their questions; you only read until they click <strong>Send back to</strong> you, and <strong>Take it back</strong> ends it sooner. You get an email and a row in Needs you, and the top of the review shows what they changed. Each changed goal is marked <strong>Changed by</strong> with the original; a removed goal stays struck through, and <strong>Bring it back</strong> restores it. Send it for adjustments again as often as needed; removed goals are deleted when the review is approved and are not in the PDF.</p>
        <p className="m-0">There is no separate field for the final remarks: after the meeting, write them at the end of your notes.</p>
      </Step>

      <Step n={12} title="Send it to read and agree">
        <p className="m-0">When the meeting is over, Needs you shows <strong>Send</strong> &hellip; <strong>&apos;s review to read and agree</strong>, and the bar at the bottom of the review has <strong>Send to</strong> their first name <strong>to read and agree</strong>. The button works as soon as the meeting is booked, so you can send right after a meeting held earlier than planned. Click it and confirm: the window says that nothing can be changed after this, unless it is sent back. The notes, the goals and your feedback lock for both of you, and the person gets it by email and in Needs you.</p>
        <p className="m-0">When they click I have read and agree, the review is approved by itself: it locks for good, the PDF is saved to Google Drive in a folder for the year, and HR and you are told. There is nothing for you to approve.</p>
        <p className="m-0">They can also send it back to you with a reason, shown at the top of the review: you are told by email, the review is at the meeting step again, and you change it and send it once more. While they have not agreed yet, you can do the same yourself with <strong>Take it back</strong> and a reason they read.</p>
      </Step>

      <Tip title="Any step can go back one.">Always with a reason the other person reads: the review back to the self-review, the meeting back to the review and, from read and agree, back to the meeting, by the person (Send back) or by the reviewer (Take it back). An approved review does not go back.</Tip>

      <Part title="Two reviewers">Someone who leads their own team and also works in another team is reviewed by both: the person they report to, for their own team, and the other team&apos;s Team Leader. Company settings, Human Resources lists them, and a Super Admin can add or remove one.</Part>

      <Step n={13} title="Each reviewer has their own part" picture={<Picture caption="Sam Patel, reviewed by Chris Taylor for SEO and by Jordan Lee for the Writers; seen by Jordan." height={600}><ReviewPagePicture step="two" /></Picture>}>
        <p className="m-0">There is one self-review. Each reviewer then has their own <strong>Review by</strong> part, their own meeting and notes (with the person&apos;s notes beside them), and sends their own part to read and agree. Each goal says which reviewer it is for, under <strong>For</strong>: the person picks it, and either reviewer can change any goal, add one, or give it to the other. When you change a goal, click <strong>Done</strong> to close it; every change is saved as you make it.</p>
        <p className="m-0">Booking the meeting invites the other reviewer too, to make it one meeting for both parts. The person agrees to each part, or sends it back to that reviewer. The review is approved, and copied to Drive, only when they have agreed to both; the PDF has both parts.</p>
      </Step>

      <Part title="For the VP of Operations, the CISO and HR">The roles are picked in Admin, Company settings, Human Resources. The VP of Operations starts the reviews and adds their own priorities; the CISO writes the Company Priorities; HR sees every review and is told when one is approved. The CISO reviews the VP of Operations, and nobody reviews the CISO, who has no review of their own.</Part>

      <Step n={14} title="Before the start">
        <p className="m-0">In <strong>Company settings</strong>, <strong>Human Resources</strong>: the <strong>Roles</strong>, <strong>Who takes part</strong> (every employee in the Directory, plus anyone added there, a contractor for example), <strong>Two reviewers</strong>, and the <strong>Google Drive</strong> folder for the PDFs.</p>
        <p className="m-0">In the same place, <strong>Import last year&apos;s reviews</strong> picks the files from Google Drive; each is matched to a person by its name. Fix any marked Check or No match, then check the goals and Job Description read from each file. From the second year on, this is not needed.</p>
      </Step>

      <Step n={15} title="Start the reviews" picture={<Picture caption="Before the start, as the VP of Operations sees it." height={620}><StartCyclePicture /></Picture>}>
        <p className="m-0">From the second Monday of November, the VP of Operations has <strong>Start the reviews</strong> in Needs you. In Human Resources, Reviews, click <strong>Start Reviews</strong>: the window confirms the year (only the current one) and shows every date it sets from today. Click <strong>Start</strong>.</p>
        <p className="m-0">Everyone&apos;s self-review opens with an email, and the CISO and the VP are asked for the priorities. A Super Admin can start it too, when the VP cannot.</p>
      </Step>

      <Step n={16} title="The priorities" picture={<Picture caption="The priorities, as the CISO sees them." height={620}><PrioritiesPicture /></Picture>}>
        <p className="m-0">In Reviews, click <strong>Priorities</strong>. The CISO writes the <strong>Company Priorities</strong> within two days; the VP of Operations adds theirs within four. Each clicks <strong>Mark them ready</strong>: when both are ready, the goals for next year open in every self-review. Every review shows both.</p>
        <p className="m-0">Below, <strong>Teams</strong> shows how many priorities each Team Leader has written in their self-review.</p>
      </Step>

      <Step n={17} title="Follow the year" picture={<Picture caption="The progress block and the year's list." height={760}><ReviewListPicture /></Picture>}>
        <p className="m-0">On top of Reviews, the progress block lists each step: who does it, how many have done it, <strong>Waiting on</strong> (who is left, or who did it and when), its date and its state. Click a step to open it in place: <strong>Not done</strong>, late first, with <strong>Remind</strong> and <strong>Remind all late</strong> (by reviewer in the reviewers&apos; steps), and <strong>Done</strong>. <strong>All steps</strong>, <strong>Not finished</strong> and <strong>Late</strong> choose which steps show. The VP and HR can <strong>Change the dates</strong>.</p>
        <p className="m-0"><strong>How reminders work.</strong> A reminder goes to whoever the step waits on, and to you too when something waits on you. In the self-review and team priorities, that is the person; in the reviewers&apos; steps, it is the reviewer, so the button says who: <strong>Remind Clarise</strong> on Alyssa&apos;s row emails Clarise. A row that waits on an earlier step has no button.</p>
        <p className="m-0">Each person gets <strong>one email a day at most</strong>, listing everything waiting on them in every step: someone late on their team priorities, their self-review and a review they write gets one email with the three. Which button sends it does not matter. <strong>Remind all late</strong> says how many people it reaches; <strong>Remind everyone late</strong>, on top of the block, reminds everyone late in any step at once. Clicked again the same day, in any step, it skips whoever already had one, emails only the others, and the message on screen names who was skipped. The next day it starts again, with what is still waiting.</p>
        <p className="m-0">Under it, <strong>People in the review</strong> lists each person&apos;s review. Filter it by step, by <strong>Waiting on me</strong> or <strong>Late</strong>, or find a person by name.</p>
        <p className="m-0">When a step is done before its date, the block offers <strong>Move the later dates up</strong> by the days saved. A late step never pushes the dates after it. From 2 days late, the VP sees the people in Needs you.</p>
      </Step>

      <Part title="The 6-month check-in">Six months after the start, everyone looks at their goals again with the person who reviewed them.</Part>

      <Step n={18} title="Start it and check the priorities">
        <p className="m-0">The VP of Operations gets <strong>Start the 6-month check-in</strong> in Needs you; in Reviews, click <strong>Start check-in</strong>. Then, in Priorities, the VP and the CISO go through each Company Priority under <strong>The priorities at mid-year</strong>: <strong>No change</strong>, <strong>Changed</strong> (say what and why) or <strong>Added</strong>.</p>
        <p className="m-0">Click <strong>Priorities checked, tell everyone</strong>: each person and each reviewer get the check-in in Needs you and by email. The check-in has its own progress block in Reviews.</p>
      </Step>

      <Step n={19} title="The check-in in each review" picture={<Picture caption="Alex's check-in, as Jordan sees it." height={640}><ReviewPagePicture step="checkin" /></Picture>}>
        <p className="m-0">Each approved review gets a <strong>6-month check-in</strong> part, with the priorities as checked on top. The reviewer clicks <strong>Book the check-in</strong> (the Agenda, filled in). Together they tick goals done, the reviewer clicks <strong>Adjust</strong> or <strong>Add a goal</strong>, and each writes their notes.</p>
        <p className="m-0">The reviewer clicks <strong>Finish the check-in</strong>: the person gets the notes by email and in Needs you. With two reviewers, each one has their own block.</p>
      </Step>
    </div>
  )
}
