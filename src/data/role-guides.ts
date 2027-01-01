/** Short guides for each role: what to do first, step by step, and what to do when something fails. */
import { FUNCTION_SCREENS } from "./modules";
import type { PortalFunction } from "./settings";

export const START = [
  "Choose the episode at the top. Every screen then shows only that episode.",
  "Open My Work. It lists your tasks, answers that wait for you, and what is late.",
  "Open a task, change its status when you start, and write in the comments what others must know.",
  "Hand work in for review when it is ready. The person who reviews finds it in their My Work.",
];
/** The usual way through each module, in order. */
export const MODULE_STEPS: Record<string, string[]> = {
  "Creative & Content": ["Fill in Episode DNA and choose the direction first. Later work follows it.", "In Creative production, add what the episode needs and make the work for it.", "Hand in a version with its file and ask for a review.", "Release the hosted guide when the direction and the artwork are approved."],
  "Marketing & CRM": ["Read Performance and check how fresh the figures are.", "Prepare campaigns and posts as drafts. Only people who allowed messages may get them.", "Answer guests in Customer service. Pass sensitive requests to a person.", "Publish website changes only after somebody has looked at the preview."],
  Artists: ["Open a booking and prepare the offer.", "Send the offer to the agent and wait for the answer. A change becomes a new version.", "In Advancing, collect the rider, travel and hospitality, and accept or return each part.", "Ask for approval of photos and texts before anybody uses them."],
  Production: ["Check Readiness first: it lists what is still missing for the event.", "Build the schedule and publish it. A change after that needs a new version.", "On the day, open Show day on your phone and write down every incident."],
  "Commercial & Partners": ["Add a sponsor to the pipeline and write the next step with a date.", "Send a proposal and keep each version.", "After the agreement, record proof for every promised benefit."],
  Finance: ["Check the budget before you approve a cost.", "Match every payment with its order, invoice or sale.", "Close an event only when all differences are explained."],
  Merchandise: ["Add the product with its sizes and the approved artwork.", "Receive goods into a storage and move them to the stand.", "Record sales and returns, then count and explain every difference."],
  People: ["Open a role with dates and fee, and publish it.", "Review applications. Notes and scores stay with the hiring team, messages go to the candidate.", "Send the offer. When it is accepted, a crew case opens with the contract and the briefing."],
  Intelligence: ["Read the reports and open a figure to see where it comes from.", "Read every draft of an AI employee before it is used. Turn your corrections into tests."],
  Procurement: ["Write the request with quantities, date and place.", "Ask at least two suppliers and compare the quotes like for like.", "Order after the approval, then match the delivery and the invoice with the order."],
  "Asset Library": ["Search here before you make something new.", "Use only approved files, and check until when they may be used."],
  "Media Library": ["Add a file with its source, credit and where it may be used.", "Ask for a review. Others can use it after the approval."],
};
/** For people outside FoN. They see only their own portal. */
export const OUTSIDE_STEPS: Record<string, string[]> = {
  "local-hero": ["Accept the invitation and read “Next for you”.", "Confirm the responsibilities, then send each file or answer.", "To correct something, open it under “Everything else” and send a new version. The accepted one stays valid until then."],
  candidate: ["Your application shows how far it is.", "Choose an interview time when you are asked, and answer the offer before its date.", "Write to the hiring team on the same page."],
  vendor: ["Read what FoN needs and send your quote before the date.", "Confirm the order and keep your papers valid.", "Send a corrected quote when the request changes. The earlier one stays in the history."],
  artist: ["Answer the offer, or say what should change.", "Send the rider, travel and hospitality. A change is a new version.", "Read the newest day sheet and confirm it."],
  partner: ["Read the agreed scope and confirm it.", "Send files and texts by their dates.", "Write to FoN when something stops you."],
  sponsor: ["Read what you get and send your logo and brand rules.", "Look at the proof of each benefit and confirm it, or say what is missing."],
};
export const WHEN_IT_FAILS = [
  "A screen says that something was not saved: do not close it. Copy your text, load the page again and look whether it is there.",
  "Somebody else changed the same record: the portal keeps both changes where it can. Where it cannot, read their version first, then make your change again.",
  "You cannot open a page you need: ask a person with full access. Do not share accounts.",
  "Anything else: choose “Give feedback” in your menu on the screen where it happened. It takes a picture and notes the error.",
];
export const RUNBOOK = [
  "Someone starts: invite them, give them a role in their episodes only, and check with them what they can open.",
  "Someone leaves: hand over their work first, then switch the person off in Settings, Users.",
  "An email is blocked: open the outbox, read the reason, correct it and choose Try again.",
  "A setting looks wrong: Change history shows who changed it, when, and what it was.",
  "A service does not answer: follow “How work goes on without the connection”, and compare both sides when it is back.",
  "An AI employee did something wrong: pause it, mark the draft, and make the mistake a test before the next release.",
];
export const KNOWN_LIMITS = ["No email is sent. The outbox only shows what would happen.", "Google can be connected for reading. No other service and no AI model is connected. An agent of your own can work here with a key.", "Files in Google Drive stay there. The portal shows names, links and the beginning of documents and sheets. Files you upload are kept in the portal.", "The work of AI employees is saved only in the browser where it was made."];

/** The functions of each module with their screens, for the ones that have one. */
export const byModule = (functions: PortalFunction[]) => [...new Set(functions.map((f) => f.module))].map((module) => ({ module, steps: MODULE_STEPS[module] ?? [], screens: functions.filter((f) => f.module === module && FUNCTION_SCREENS[f.name]).map((f) => ({ name: f.name, href: FUNCTION_SCREENS[f.name] })) }));
