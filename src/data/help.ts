/**
 * Help: what every part of the portal is for, with pictures of the real screens.
 * scripts/help/capture.mjs opens each `path` in the sample portal, does what `before` says, takes the picture and looks up where every mark is.
 * So the numbers sit on the real button. When a screen changes and a mark is gone, the script says so. Nothing is imported here, because the script reads this file by itself.
 */

/** `at` says which part of the screen the number points to: "button:New booking", "link:…", "label:…", "heading:…", "tab:…" or "css:…". */
export type Mark = [at: string, text: string];
/** `before` is done first, such as "click:button:New booking". */
export type Shot = { id: string; path: string; about: string; before?: string[]; marks: Mark[] };
export type Topic = {
  id: string; title: string; href: string; intro: string; shots: Shot[];
  /** What to do, in order. */
  steps: string[];
  example: string;
  /** What often goes wrong, and what to do then. */
  trouble: [problem: string, answer: string][];
};
/** With a `module`, only people who may read something in it see the group. */
export type Group = { id: string; title: string; about: string; module?: string; topics: Topic[] };

export const FIRST_DAY = ["find-your-way", "my-work", "projects-tasks", "chat", "profile"];

export const GROUPS: Group[] = [
  { id: "start", title: "Start here", about: "Find your way, your work and your settings.", topics: [
    { id: "find-your-way", title: "Find your way", href: "/", intro: "Every screen has the same frame: the menu on the left, and at the top where you are, starting with the episode. The search and your own menu are at the top on the right.",
      shots: [
        { id: "frame", path: "/budget", about: "A screen with the menu and the top bar", marks: [
          ["css:.crumbs li:last-child", "Where you are. Choose a name to go back up, or the arrow next to it to go to another screen at the same step."],
          ["css:.crumb-episode", "Choose the episode you work on. Every screen then shows that episode. “All operations” shows everything you may see."],
          ["button:Search workspace", "Search screens, tasks, people, files and events. Press ⌘ K on a Mac or Ctrl K on Windows to open it from anywhere."],
          ["button:Your menu", "Your own menu: personal settings, your work, this help, and feedback."],
          ["css:.side-menu a[href='/my-work']", "The main menu. A green number says how many things wait for you there."]] },
        { id: "search", path: "/", about: "The search with a few letters typed", before: ["click:button:Search workspace", "type:nova"], marks: [
          ["css:dialog[open] input", "Type any word, such as a name, a title or a number like B-001. Words inside uploaded PDF, Word, Excel and PowerPoint files are found too."],
          ["css:dialog[open] a", "Pick a result with the mouse, or with the arrow keys and Enter."]] },
        { id: "user-menu", path: "/", about: "The menu of the person, open", before: ["click:button:Your menu"], marks: [
          ["link:Personal settings", "Your name, photo, contact details, and the appearance of the portal for you."],
          ["link:Help for this screen", "Opens the guide for the screen you are on."],
          ["link:Guide for your role", "One page with what your role does first. You can print it."],
          ["switch:Dark mode", "Light text on a dark page, for the evening or a dark stage. Only you see it."],
          ["button:Give feedback", "Something is wrong or missing? This takes a picture of the whole page and sends it with your words."]] }],
      steps: ["Choose the episode at the top.", "Open a part of the portal from the menu on the left, or search for it.", "Modules such as Artists or Finance are on the page Workspaces, and have tabs for their own screens.", "Go back with the back button of your browser. Nothing you saved is lost."],
      example: "You need the offer for Nova Prado. Press ⌘ K, type “nova”, and open the booking. You do not have to know which module it is in.",
      trouble: [["A screen looks empty.", "Look at the episode at the top. You may have another episode chosen."], ["A menu item that a colleague has is missing.", "Your role does not open that part. Ask a person with full access."], ["The search does not find the words in a file.", "You find only files that you may open. A scan has no text inside, only a picture of it, and old files such as .doc and .xls are found by their name only. A new file can take a minute."]] },
    { id: "company-home", title: "Company Home", href: "/", intro: "The first page after you sign in. It has shortcuts to your last work, messages that mention you, and the episodes.",
      shots: [{ id: "home", path: "/", about: "Company Home", marks: [
          ["button:Developer help", "A question mark next to a title explains that one screen."],
        ["link:Last working record", "Goes back to the last task or page you opened."],
        ["link:Episode Command Center", "The whole event on one page: what is decided and what is late."],
        ["button:Mark as seen", "Clears the list after you have read who wrote your name."],
        ["link:All episodes", "All episodes, and the way to start a new one."]] }],
      steps: ["Read the mentions first. Somebody is waiting for your answer there.", "Use “Last episode” or “Last working record” to go on where you stopped.", "Further down, the directory leads to people, purchases, files and pages."],
      example: "In the morning you see that Production lead asked how many radios the photo team needs. Open the link, answer there, and then mark the mentions as seen.",
      trouble: [["“Last working record” is not there.", "The record was deleted, or its episode is in the archive."]] },
    { id: "my-work", title: "My Work", href: "/my-work", intro: "Everything that waits for you, from every part of the portal, in one list. Start here every day.",
      shots: [
        { id: "my-work", path: "/my-work", about: "My Work with the list of tasks", marks: [
          ["label:Due date", "Sort by date, or show only work that is late or stuck."],
          ["heading:Needs your help", "Work of others that is late or stuck, when you are the person above them."],
          ["link:more things wait", "Jumps to what waits outside tasks: reviews, offers, invoices and files."],
          ["heading:Waiting on me", "Work where others wait for you. Do this first."],
          ["button:New work request", "Ask for work from anybody, or write down a task for yourself."]] },
        { id: "my-work-open", path: "/my-work", about: "One task open next to the list", before: ["click:button:Approve the artist announcement"], marks: [
          ["label:Status", "Change the status as soon as it changes. Others see it at once."],
          ["button:Post comment", "Write what others must know. Type @ and a name to call somebody."],
          ["link:Open full task", "The whole task, with its brief, files and history."]] }],
      steps: ["Open a task in the list. Its details show on the right.", "Set the status to “In progress” when you start.", "Write questions and answers in the comments, not in private messages.", "When the work is ready, set “Pending approval”. The person who reviews finds it in their own My Work.", "Take a task that nobody has with “Take it”.", "Look at “Needs your help”. Open a task there, and write a comment or give it another owner or date."],
      example: "“Approve the artist announcement” is late. Open it, read the brief, set the status to Done, and write “Approved, please publish today @Marketing lead”.",
      trouble: [["A task I finished is still here.", "Its status is not Done yet. Finished work shows only with “Show completed”."], ["A task says that nothing has happened.", "It was started and nobody changed it for some days. Write a comment, set “Blocked”, or move the date. Then the line goes away."], ["Why does somebody else see my late task?", "After some days the person above you in People sees it too, so that they can help. The days are set in Settings, Workspace defaults."], ["Somebody else’s work is in my list.", "Look at the choice “Owner”. Set it to yourself."]] },
    { id: "profile", title: "Your profile and how the portal looks", href: "/profile", intro: "What colleagues see about you, and your own choice of theme, light or dark, and space.",
      shots: [{ id: "profile", path: "/profile", about: "The personal settings", marks: [
        ["button:Add a photo", "Your photo shows next to your name everywhere. You choose which part of it."],
        ["label:Colleagues can email me", "Nobody sees your address or number until you allow it here."],
        ["label:Away", "Say that you are away, so that nobody waits for you."],
        ["button:Save profile", "Saves your details. Your card on the right shows what colleagues see."]] },
        { id: "profile-look", path: "/profile", about: "Appearance", marks: [
          ["label:Storefront", "A theme changes the colours, the menu and the corners. Freaks of Nature is the main one."],
          ["label:Dark", "Light text on a dark page. It goes with every theme."],
          ["label:Compact", "Little space between things, so more fits on the screen."],
          ["label:Expanded", "More space between things. Text and the menu stay the same size."]] }],
      steps: ["Open your menu in the top right corner and choose “Personal settings”.", "Fill in your details and save.", "Under Appearance choose a theme, light or dark, and how much space you want. It shows at once, in this browser only."],
      example: "You go on holiday for a week. Choose “Away”, write until when, and save. Your card then says so.",
      trouble: [["I cannot change my role here.", "Roles and access are set by a person with full access, under Settings."], ["On another computer the portal looks different.", "Your appearance is kept in each browser. Choose it there too."]] },
    { id: "feedback", title: "Give feedback or report a mistake", href: "/feedback", intro: "Tell the team what is wrong or missing. The portal adds a picture of the page and any errors by itself.",
      shots: [{ id: "feedback", path: "/my-work", about: "The feedback window", before: ["click:button:Your menu", "click:button:Give feedback"], marks: [
        ["css:dialog[open] textarea", "Say what you wanted to do, and what happened."],
        ["css:dialog[open] img", "The whole page as you saw it. Look at it before you send it."]] }],
      steps: ["Stay on the screen where it happened.", "Open your menu and choose “Give feedback”.", "Write one or two sentences and save.", "“All feedback” in the same menu shows the open and finished reports."],
      example: "“I added a shift for Ana, and the roster shows it on the wrong day.” With the picture, somebody can find the cause without asking you again.",
      trouble: [["The picture shows something private.", "Take the picture out before you save, and describe the problem in words."]] },
  ] },

  { id: "together", title: "Work together", about: "Tasks, calendar, pages, chat and the assistant.", topics: [
    { id: "projects-tasks", title: "Projects & Tasks", href: "/projects-tasks", intro: "All projects and tasks of the company and its episodes. A project is a goal with several tasks.",
      shots: [
        { id: "board", path: "/projects-tasks", about: "The board with projects in columns", marks: [
          ["button:Board", "See the same work as a board, list, table, timeline or calendar."],
          ["button:Awaiting review", "Only what waits for somebody’s approval."],
          ["button:View options", "Choose departments, owners and dates, and what shows on the cards."],
          ["button:New project", "Start a project. Add its tasks right away under “Action items”."]] },
        { id: "task", path: "/projects-tasks?record=announcement", about: "A project, open", marks: [
          ["label:Status", "Where the work is: requests, backlog, in progress, blocked, pending approval or done."],
          ["label:Owner", "One person is responsible. Work without an owner gets lost."],
          ["label:Due date", "The day it has to be ready. It also shows in the calendar."],
          ["heading:Brief", "What is needed and how you know that it is done."],
          ["button:Add task", "Cut the project into tasks, each with its own owner."]] }],
      steps: ["Choose “New project” for a goal, or “New work request” in My Work for one task.", "Give it an owner, a due date and an episode.", "Write the brief: the result, the limits, and who approves it.", "Add tasks, files from the library, and links.", "Move a card on the board to change its status."],
      example: "For “Artist announcement”, the brief says what is announced, the action items are the artwork, the approval and the posts, and each one has its own owner and date.",
      trouble: [["I cannot find a project.", "Look at the episode at the top and at “View options”. A filter may be on."], ["A project is done, but its bar is not full.", "The bar counts tasks. Finish or delete the ones that are left."]] },
    { id: "workspaces", title: "Workspaces and modules", href: "/workspaces", intro: "All episodes that are open now, and the door to every module.",
      shots: [{ id: "workspaces", path: "/workspaces", about: "The page Workspaces", marks: [
        ["link:Open workspace", "One episode with its tasks, pages and modules."],
        ["button:Use for a new episode", "Starts a new episode with the same work and responsibilities."],
        ["link:New episode", "Starts an empty one."],
        ["link:Archive", "Past events, and ideas that never opened."],
        ["css:.modules a[href]", "The modules. Each one opens its own screens."]] }],
      steps: ["Open the episode you work on.", "Choose a module, such as Production or Finance.", "Use the tabs at the top of a module to go between its screens."],
      example: "Club Takeover went well, and you plan another one. Choose “Use for a new episode”, keep the chosen work and the responsibilities, and fill in the new venue.",
      trouble: [["A module is missing.", "Your role cannot read anything in it. Ask a person with full access."]] },
    { id: "calendar", title: "Calendar", href: "/calendar", intro: "Events, deadlines, artist sets and posts of every episode in one month.",
      shots: [{ id: "calendar", path: "/calendar", about: "The calendar of a month", marks: [
        ["label:Show", "Choose what shows, such as only task deadlines or only artist sets."],
        ["button:Add hold or milestone", "A hold keeps a day free. A milestone is a day everybody must know."],
        ["button:Download calendar file", "A file for Google Calendar, Apple Calendar or Outlook."],
        ["button:Next month", "Go to another month."]] }],
      steps: ["Choose the episode at the top, or “All operations” to see clashes between episodes.", "Click an entry to open the record behind it. The date changes there.", "Click a day to see all of it."],
      example: "You want to keep 15 May free for a venue visit. Add a hold with that date, and it shows for everybody in that episode.",
      trouble: [["A date in my own calendar is old.", "The downloaded file is a copy. Download it again after changes."]] },
    { id: "pages", title: "Pages & guides", href: "/pages", intro: "Write documents together: handovers, meeting notes, guides and briefs.",
      shots: [{ id: "page", path: "/pages?page=p-guide", about: "A page, open for writing", marks: [
        ["button:Blank page", "Start empty, or from a handover, meeting notes or design notes."],
        ["label:Search pages", "Finds words in titles and in the text."],
        ["button:Comment, 1 open", "Ask about one line. The comment stays next to it until somebody resolves it."],
        ["button:Share this page", "Makes a link for one reader outside FoN, until a day you choose."],
        ["button:Print or save as PDF", "Prints the page without the menus."]] },
        { id: "page-versions", path: "/pages?page=p-guide", about: "The earlier versions of a page", before: ["click:button:Add a line", "type:Bring your own torch", "click:button:Earlier versions"], marks: [
          ["css:dialog[open] .versions > nav button", "Who wrote, and when. The newest is on top."],
          ["button:Bring this version back", "The title and the text come back. The page as it is now stays in the list, so you can undo this."]] }],
      steps: ["Choose a template on the left, and give the page a title.", "Write line by line. Type / at the start of an empty line for headings, lists, tables and files.", "Choose the episode and the module, so that others find the page.", "Share it when somebody outside has to read it: choose “Share this page”, and then “Get the address”, and send them the address yourself. You can switch the link off again."],
      example: "After the production meeting, choose “Meeting notes”, write the decisions, and mention people with @. They find it under Mentions.",
      trouble: [["Somebody deleted or changed something I need.", "Choose “Earlier versions” at the top of the page, find the time, and bring that version back. The portal keeps one before each person starts to write, and every fifteen minutes of a long turn."], ["Somebody outside cannot open my link.", "It ended, was switched off, or somebody made a newer address. Choose “Get the address” once more under “Shared outside”."], ["Somebody else wrote on the same page.", "The portal keeps what both of you wrote. Where you both changed the same line, theirs shows, and the notice can put yours back."], ["A file on the page shows an old version.", "Set its version to “Newest approved”."]] },
    { id: "chat", title: "Chat", href: "/chat", intro: "Short messages in channels and between two people. Decisions belong in the task or on the page.",
      shots: [{ id: "chat", path: "/chat", about: "A channel in the chat", marks: [
        ["button:New channel or message", "Open a channel for a subject, or write to one person."],
        ["link:# creative", "A number says how many messages you have not read."],
        ["link:Reply", "Answer one message, so that talks stay apart."],
        ["button:Attach work", "Link a task or a page, instead of describing it."],
        ["button:Suggest for company knowledge", "Good answers can become a fact that everybody finds."]] },
        { id: "chat-private", path: "/chat", about: "A private channel", before: ["click:button:New channel or message", "click:label:Private: only the people you choose see it"], marks: [
          ["label:Private: only the people you choose see it", "Without this, everybody in the episode sees the channel."],
          ["label:Add a person", "You can add and take out people later as well."]] }],
      steps: ["Choose a channel on the left. A lock means that it is private.", "Write your message. Type @ and a name to call somebody.", "Attach the task you talk about.", "Pass a good answer on as company knowledge."],
      example: "The venue sends new load-in times. Write it in # production, attach the page with the plan, and mention Production lead.",
      trouble: [["I do not see a channel.", "Channels belong to an episode. You see those of your episodes. In a private channel, somebody who is in it has to add you. Administrators cannot see it either."], ["Nobody answers.", "Mention the person with @, or make a task when it has to be done by a day."]] },
    { id: "assistant", title: "The assistant and Janus", href: "/janus", intro: "Ask what waits, who has something, or where to change it. Where Janus is switched on, it answers in your own language. Until then the portal answers from its own records.",
      shots: [{ id: "assistant", path: "/projects-tasks", about: "The assistant, open next to a screen", before: ["click:button:Assistant"], marks: [
        ["button:What should I do next?", "A few questions to start with."],
        ["label:Ask about this workspace", "Ask in your own words, about the screen you are on."],
        ["link:Open Janus", "The same talk on a whole page, with your earlier ones."],
        ["button:Close", "Closes it. Your conversation stays."]] }],
      steps: ["Open “Assistant” in the bottom right corner, or “Janus” in the menu on the left, right below Company Home.", "Ask one thing at a time, with names and dates.", "Read what it found, and open the record to check it.", "When it prepares a change, you decide whether to save it."],
      example: "Ask “What is due today?”. You get a list with links, and can open each one.",
      trouble: [["It does not know the answer.", "It finds only what is written in the portal and what your role may read."], ["Janus says “Not connected”.", "Somebody who runs the company switches it on in Settings, AI & MCP."], ["Can others read my conversation?", "No. With Janus it is saved for you alone, and you can delete it."]] },
    { id: "archive", title: "Archive", href: "/archive", intro: "Events that took place, and ideas that never opened. They stay apart, so that a plan is never counted as a result.",
      shots: [{ id: "archive", path: "/archive", about: "The archive", marks: [
        ["heading:Past events", "What took place, with what the team learned."],
        ["heading:Never opened", "Only plans, and why they stopped."],
        ["button:Write down an older one", "For events from before the portal. Write only what you know."],
        ["button:Archive Lis Be Freaks", "Moves an episode here. It keeps all of its records."]] }],
      steps: ["Close the money and the stock of an event first.", "Archive it, and write what you learned.", "You can still open its records later."],
      example: "For a boat party that never opened, write why: the boat could not carry the sound system. The next team does not have to find it out again.",
      trouble: [["An episode is gone from the choice at the top.", "It was archived. Open it here."]] },
  ] },

  { id: "setup", title: "Plan an episode", about: "From the first idea to the work that has to be done.", topics: [
    { id: "new-episode", title: "Start a new episode", href: "/setup?view=new", intro: "An episode is one event. You can start with the deal, when venue and date are still open.",
      shots: [{ id: "new-episode", path: "/setup?view=new", about: "The first step of a new episode", marks: [
        ["button:1 Deal and details", "Four steps. You can go back to each one."],
        ["label:Venue runs production and entry", "Start with the kind of deal. It fills in who does what, and you can change it."],
        ["label:Permanent ID", "Season and number, such as S2/E04. It never changes and is never used twice."],
        ["label:Event date", "Leave it empty until the date is confirmed."],
        ["button:Continue", "A draft is saved as soon as you type."]] }],
      steps: ["Choose the deal, and give a working name and the permanent ID.", "In step 2, check who holds each function and which income.", "In step 3, choose the work this event needs.", "In step 4, read what is still open, and create the episode.", "It now shows at the top of every screen."],
      example: "A club in Lisbon offers a night and runs the entry itself. Choose “Venue runs production and entry”, name it “Lisbon night”, and leave the date empty.",
      trouble: [["“This ID already belongs to…”", "Another episode has it. Take the next number."], ["Tasks have no dates.", "They get them when the event date is set in Episode scope."]] },
    { id: "idea", title: "Evaluate an idea", href: "/setup?view=idea", intro: "Work out if an event pays off before you promise anything: profit, break-even and the cash you need first.",
      shots: [{ id: "idea", path: "/setup?view=idea", about: "An idea with its figures", marks: [
        ["label:Idea name", "Each idea has its own figures."],
        ["label:Tickets sold", "Move it to see what happens when fewer people come."],
        ["button:Copy", "Compare two versions of the same plan."],
        ["button:Start an episode from this", "Takes the figures over into a new episode."]] },
      { id: "idea-costs", path: "/setup?view=idea", about: "The costs of an idea", marks: [
        ["heading:Costs", "Every cost with its currency and payment terms."],
        ["button:Split", "Cuts a cost into payments, each with its own day."]] }],
      steps: ["Choose “New idea”, and enter the capacity and the prices.", "Add the costs with their currencies and payment days.", "Look at the break-even and the lowest point of the cash.", "Start an episode from it when the answer is yes."],
      example: "With 700 visitors the night earns money, with 500 it does not. Ask for a smaller deposit, or look for a sponsor first.",
      trouble: [["I cannot see a colleague’s idea.", "Ideas are seen by the person who made them and by people with full access."], ["A cost in pounds is not counted.", "Enter the exchange rate next to it."]] },
    { id: "setup-responsibilities", title: "Responsibilities and income rights", href: "/setup?view=responsibilities", intro: "Who holds each function at this event: FoN, the Local Hero, the venue, or both. The work and the budget follow from it.",
      shots: [{ id: "setup-responsibilities", path: "/setup?view=responsibilities", about: "Who holds each function", marks: [
        ["label:Strategy & episode", "Choose who holds the function. “Not agreed” stays open until you decide."],
        ["button:Set these to out of scope", "For everything this event does not need."],
        ["heading:Revenue rights", "Who gets which income, and what part is ours."],
        ["heading:Responsibility matrix", "R does the work, C is asked first, I is told."]] }],
      steps: ["Go through the functions with the partner.", "Set the shares of each income.", "Fill in the matrix for work that two sides share.", "Agree the details with the partner under Responsibilities & drives."],
      example: "The venue runs the bar and keeps all of its income. Set “Bar and food” to Venue, and the budget stops counting it.",
      trouble: [["Somebody has a function here but cannot open a screen.", "This gives nobody access. Access is set under Settings, Roles & permissions."]] },
    { id: "setup-scope", title: "Episode scope", href: "/setup?view=scope", intro: "The facts of the event and the list of work it needs.",
      shots: [{ id: "setup-scope", path: "/setup?view=scope", about: "Details of an episode", marks: [
        ["label:Event date", "When the date moves, the portal asks why and keeps the reason."],
        ["button:Save details", "Saves the facts for every screen of this episode."],
        ["heading:What a change still has to reach", "Places that still have an old time or date. Each one leaves the list when it is right."],
        ["button:Club takeover", "Chooses the usual work for a kind of event. Change it afterwards."],
        ["link:Open the task generator", "Turns the chosen work into tasks."]] }],
      steps: ["Fill in venue, city, date, capacity and time zone when they are agreed.", "Choose the work for this event.", "After a change, go through “What a change still has to reach”."],
      example: "The night moves by one week. Enter the new date and why, and then open each place in the list, such as the timetable and the crew shifts.",
      trouble: [["I removed work, but the tasks are still there.", "Tasks that exist stay. Delete them in Projects & Tasks."]] },
    { id: "setup-budget", title: "Budget & cash flow", href: "/setup?view=budget", intro: "The plan for the money of one episode. Finance compares it later with what really happened.",
      shots: [{ id: "setup-budget", path: "/setup?view=budget", about: "The plan of an episode", marks: [
        ["label:Capacity", "Comes from Episode scope."],
        ["button:Add an advance", "Money you receive before the event."],
        ["button:Add a cost", "One line for each cost, with its payments."],
        ["button:Save a copy as an idea", "Try something without changing the plan."],
        ["button:Download as a spreadsheet", "For Excel, Numbers or Google Sheets."]] }],
      steps: ["Enter prices and expected visitors.", "Add all costs, also small ones.", "Read “If fewer or more people come” and “Cash by day”.", "Accept the plan as the first budget under Finance, Budget & cash."],
      example: "Cash by day shows that you need money 60 days before the event for two deposits. Plan an advance from a sponsor for that day.",
      trouble: [["The bar shows no income.", "Look in Responsibilities at who holds it, and at our share."]] },
    { id: "setup-tasks", title: "Task generator", href: "/setup?view=tasks", intro: "Turns the chosen work into tasks with owners and deadlines.",
      shots: [{ id: "setup-tasks", path: "/setup?view=tasks", about: "The task generator", before: ["select:label:Show=Everything"], marks: [
        ["label:Show", "Only the work of this episode, what you chose, or everything."],
        ["label:Search", "Find work by its words."],
        ["button:Preview", "Look at the tasks before they are made."],
        ["button:Add your own task", "For something that is not in the list."]] }],
      steps: ["Tick the work you want, and choose a person for each.", "Preview the tasks, and check the dates.", "Create them. The same work is never made twice."],
      example: "Tick “Permits”, give it to Production lead, and create it. The task is in their My Work at once.",
      trouble: [["No work is listed.", "Choose it in Episode scope first, or show everything."]] },
    { id: "documents", title: "Documents, templates and letterhead", href: "/setup?view=documents", intro: "Outlines for offers, contracts and agreements on the company’s letterhead. The wording is an example, and a lawyer must check it before use.",
      shots: [
        { id: "documents", path: "/setup?view=documents", about: "Templates and drafts", marks: [
          ["label:Search templates", "Finds a template by its name, type, owner or text."],
          ["button:Use Artist offer outline", "Makes a draft for the episode you chose."],
          ["button:Edit Artist offer outline", "Changes the template. Drafts that exist keep their old text."],
          ["button:New template", "For every event, or only for this one."]] },
        { id: "document-draft", path: "/setup?view=documents", about: "A draft with blanks to fill in", before: ["click:button:Use Artist offer outline"], marks: [
          ["label:Artist", "Fill in the blanks. The text below changes while you type."],
          ["css:dialog[open] [role=status]", "What is still blank. Nothing is made up for you."],
          ["css:dialog[open] .sheet", "The document as it will look, on your letterhead."],
          ["button:Save draft", "Keeps the draft, with the wording and letterhead of today."]] }],
      steps: ["Choose “Use” next to a template.", "Fill in every blank, and save the draft.", "Print it or save it as a PDF.", "For a real artist offer, use the booking under Artists. It keeps every version and the answers."],
      example: "You need an NDA for a new partner. Use “NDA outline”, enter the company and the date, save it as a PDF, and add it to the case.",
      trouble: [["I cannot edit a template.", "People with full access change templates. You can still use them."], ["I corrected a template, but my draft has the old text.", "That is on purpose. Make a new draft."]] },
    { id: "figma", title: "Figma templates", href: "/setup?view=figma", intro: "Links to the design files everybody starts from.",
      shots: [{ id: "figma", path: "/setup?view=figma", about: "The list of design files", marks: [["button:Edit the link for Hero announcement", "Paste the address of the file in Figma."]] }],
      steps: ["Copy the address of the file in Figma.", "Paste it next to the right template, and save.", "Others open it from here and from the briefs."],
      example: "The team has a new layout for stories. Change the link once, and everybody uses the new file.",
      trouble: [["The preview asks me to sign in.", "Figma decides who may see the file. Share it in Figma."]] },
  ] },

  { id: "creative", title: "Creative & content", about: "The idea of an episode, its look and the production guide.", module: "Creative & Content", topics: [
    { id: "episode-dna", title: "Episode DNA", href: "/episode-dna", intro: "Sixteen steps from the first idea to the finished guide: the story, the look, and what every later piece follows.",
      shots: [{ id: "episode-dna", path: "/episode-dna", about: "The studio with its steps", marks: [
        ["button:01 Choose what to make", "The steps, in order. You can see which are done."],
        ["button:Physical setting", "Some steps have several parts, such as the story and the place."],
        ["button:Add an idea", "Write down several ideas before you choose one. The others stay readable."],
        ["link:Production guide", "The guide that is made from the choices."]] }],
      steps: ["Go through the steps from the top.", "Collect ideas with the team, and choose one in each step.", "When you change an earlier choice, the portal says which later work has to be checked again.", "Release the guide in the last step."],
      example: "In step 3 the team chooses the story “The lost machine”. In step 4, each look is compared with that story.",
      trouble: [["A finished step is open again.", "An earlier choice changed. Check whether your step still fits, and confirm it."]] },
    { id: "creative-production", title: "Creative production", href: "/creative-production", intro: "What the episode needs, such as posters, films and posts, and the work for it.",
      shots: [{ id: "creative-production", path: "/creative-production?episode=s2-e03", about: "What the episode needs", marks: [
        ["button:Add what we need", "What, how many, which size, and where it goes."],
        ["button:Make 1 task", "Makes the work for a need, with owners and dates."],
        ["link:Open the board", "The same work in Projects & Tasks."],
        ["button:Waiting for review", "What was handed in and waits for an answer."]] }],
      steps: ["Write down what is needed.", "Make the tasks, and give each one an owner.", "The maker hands in a version with its file, and asks for a review.", "The reviewer accepts it, or says exactly what to change."],
      example: "You need four stories. Add one need with the number 4 and the size 1080 × 1920, and choose “Make 4 tasks”.",
      trouble: [["A version cannot be handed in.", "Add the file or a link to it first."]] },
    { id: "references", title: "Reference bank and moodboard", href: "/references", intro: "The pictures that explain the look. Permanent brand material stays apart from what was made for one episode.",
      shots: [
        { id: "references", path: "/references", about: "The reference bank", marks: [
          ["button:Add a reference", "Take a file from the Media Library."],
          ["heading:Permanent brand references", "The same for every episode. Use them as they are."],
          ["button:Add a note for Painted street", "Say what others should learn from the picture."]] },
        { id: "moodboard", path: "/moodboard", about: "The moodboard", marks: [
          ["button:Pin a picture", "Adds a picture to the board."],
          ["button:Hand over to a designer", "Gives a designer the chosen look with its notes."],
          ["button:Move Painted street later", "Puts the most important picture first."]] }],
      steps: ["Add a picture with a note on why it is there.", "Pin the ones that explain the chosen look.", "Hand the board over to the designer."],
      example: "The note under “Crowd under pink light” says “The light we want”. The designer then does not copy the crowd.",
      trouble: [["My picture is not in the list.", "Add it to the Media Library first. It can be used after it was approved."]] },
    { id: "creative-direction", title: "Creative direction and learning", href: "/creative-direction", intro: "What was decided, what is still open, and what worked at earlier events.",
      shots: [
        { id: "creative-direction", path: "/creative-direction", about: "Decisions and questions", marks: [
          ["button:Ask a question", "One question to one person, with a day."],
          ["button:Answer", "The answer stays next to the question."]] },
        { id: "creative-learning", path: "/creative-learning", about: "Results of earlier pictures", marks: [
          ["button:Add a result", "What ran, where, and what it brought."],
          ["button:Compare and confirm", "Only results with the same goal are compared."]] }],
      steps: ["Ask open questions here, not in chat.", "Answer yours before their day.", "After a campaign, add what each picture brought."],
      example: "The team expected faces to work better than drawings. The result confirms it, so the next episode starts with that.",
      trouble: [["Two results cannot be compared.", "They had other goals or other people. Compare only like with like."]] },
    { id: "hosted-guide", title: "Hosted guide", href: "/guides", intro: "Issues a page as a guide for designers, partners and press. An issued version never changes.",
      shots: [{ id: "hosted-guide", path: "/guides", about: "The hosted guide", before: ["click:button:Issue the guide"], marks: [
        ["label:What is new", "Readers see this above the new version."],
        ["button:Issue", "Keeps the text and the exact versions of the files."]] }],
      steps: ["Finish the page under Pages & guides.", "Issue it, and say what is new.", "Make a link for each reader, with a last day.", "Issue a new version after changes. Readers then see it under the same link."],
      example: "The print shop gets a link to version 1. When the size of a poster changes, issue version 2, and tell them what is new.",
      trouble: [["I see a mistake in an issued guide.", "Correct the page and issue a new version. The old one stays for the record."], ["A reader cannot open the link.", "It has ended or was switched off. Make a new one."]] },
  ] },

  { id: "files", title: "Files", about: "One original of every file, with its permissions.", module: "Media Library", topics: [
    { id: "media-library", title: "Media Library", href: "/media-library", intro: "One record for each file, with all versions, notes and permissions. Look here before you ask for a file.",
      shots: [
        { id: "media-library", path: "/media-library", about: "The library with its folders", marks: [
          ["button:Add a file", "Upload the original, or paste a link to it."],
          ["label:Search files", "Names, words, people and events."],
          ["button:Save this search", "Keeps a search you use often."],
          ["label:State", "Show only approved files, or those that wait for a review."],
          ["button:Lisbon", "Folders keep files of one event or subject together."]] },
        { id: "media-file", path: "/media-library?asset=a3", about: "One file with its versions", marks: [
          ["button:Approve", "The reviewer approves exactly this version."],
          ["button:Ask for changes", "Say what has to change. The earlier version stays in use."],
          ["button:Add a new version", "A corrected file belongs here, not in a new record."],
          ["button:Change the permission", "Where the file may be used, and until when."],
          ["heading:Where it is used", "Look here before you withdraw a file."]] }],
      steps: ["Add the file, and say who made it and where it may be used.", "Choose who reviews it.", "After the approval, others can use it in tasks, posts and on the website.", "Correct a file with a new version."],
      example: "The poster has a wrong date. Add version 3 to the same record. Until it is approved, everybody goes on using the approved one.",
      trouble: [["“No version is approved yet.”", "Nobody has reviewed the file. Ask the reviewer named on it."], ["“The original is not available.”", "The link behind the file is dead. Add the original again."]] },
    { id: "asset-library", title: "Asset Library", href: "/asset-library", intro: "The shelf of one episode: the files the team works with, in an order that helps.",
      shots: [{ id: "asset-library", path: "/asset-library", about: "The shelf of an episode", marks: [
        ["button:Add to the shelf", "Puts a file from the Media Library here."],
        ["button:Download the files", "All approved files of the shelf in one package."],
        ["button:Use in a task", "Links the file to the work it is for."]] }],
      steps: ["Add the files the team needs.", "Put them in groups, such as identity, references and guide.", "Download the package for a designer or a printer."],
      example: "A new designer starts. They open the shelf of the episode and have the logo, the look and the guide in one place.",
      trouble: [["A file is not in the package.", "Only approved files go in, and only while their permission lasts."]] },
    { id: "google-files", title: "Google files", href: "/google-files", intro: "The folders that FoN keeps in Google Drive, next to the event they belong to. The files stay at Google.",
      shots: [{ id: "google-files", path: "/google-files", about: "Files from Google", marks: [
        ["label:Search", "Looks in the names and folders."],
        ["button:Look inside", "The beginning of a document or a sheet, as it is at Google now."],
        ["button:Read again", "Asks Google at once. It also happens when you open the page."]] }],
      steps: ["Choose the episode at the top.", "Search for the file, or look through its folder.", "Look inside, or open it in Google to work on it."],
      example: "You need the newest stage plan. Search for “stage”, and open it in Google. A new version there is the one you see.",
      trouble: [["A folder is missing.", "Ask somebody with full access to the company to show it in Settings, Integrations & APIs."], ["Google asks me for access.", "The portal shows the file, but your own Google account has to be allowed too. Ask the owner of the file."]] },
    { id: "share-files", title: "Share and collect files", href: "/shared-files", intro: "Give files to people outside with a link, and ask photographers and partners for theirs.",
      shots: [
        { id: "shared-files", path: "/shared-files", about: "Links to files", marks: [
          ["button:Make a link", "Choose the files, the reader and the last day."],
          ["button:What they see", "Look at it as the reader does."],
          ["button:Switch off", "The link stops at once."]] },
        { id: "contributions", path: "/contributions", about: "Files that came in", marks: [
          ["button:Ask for files", "What you need, until when, and how it will be used."],
          ["button:Accept", "Puts the file into the library."],
          ["button:Decline", "Say why, so that they can send a better one."]] }],
      steps: ["To share: make a link, look at “What they see”, and send it yourself.", "To collect: ask for files, and send the link to the photographer.", "Look at what came in, and accept or decline each file. The sender gets a receipt."],
      example: "City magazine needs press pictures. Make a link with three files, for the use “Press”, until the day after the event.",
      trouble: [["A file cannot be chosen for a link.", "It is not approved for that use."], ["The reader says the link is empty.", "Its last day has passed, or the permission for the files has ended."]] },
  ] },

  { id: "artists", title: "Artists", about: "From the first enquiry to the day sheet.", module: "Artists", topics: [
    { id: "bookings", title: "Bookings", href: "/bookings", intro: "One record for each artist and set, from the enquiry to the confirmed time.",
      shots: [
        { id: "bookings", path: "/bookings", about: "The list of bookings", marks: [
          ["button:New booking", "Artist, agency, stage and time."],
          ["link:Nova Prado", "Open a booking to see its offer, papers and history."],
          ["label:Show", "Also shows declined and cancelled ones."]] },
        { id: "booking-new", path: "/bookings", about: "A new booking", before: ["click:button:New booking"], marks: [
          ["label:FoN person", "Who talks with the agent."],
          ["label:Time zone", "Times are local at the venue."],
          ["label:Set starts", "You can leave the time open and add it before the offer."],
          ["button:Open booking", "Nothing is sent to the artist."]] }],
      steps: ["Open a booking, and put the time on hold if you need to.", "Prepare the offer.", "When the terms are agreed, a case opens for the contract and the papers.", "The set is confirmed only when the signed contract is accepted."],
      example: "An agent asks for a late set. Open a booking for Main stage, 23:30 to 01:00, and hold it until Friday.",
      trouble: [["“… already has a booking for this day.”", "Open that one. Two bookings for the same artist only confuse."], ["Two artists are on hold for one time.", "That is allowed. Only one can be confirmed."]] },
    { id: "offers", title: "Offers", href: "/bookings?booking=b1", intro: "Every version of an offer and every answer stays readable. An offer books nobody until the terms are confirmed.",
      shots: [{ id: "offer", path: "/bookings?booking=b1", about: "The offer of a booking with two versions", marks: [
        ["link:Offer", "The newest version is on top."],
        ["heading:Payments", "Read from the agreed terms: the deposit and the rest."],
        ["link:What they see", "The portal as the agent sees it."],
        ["link:Notes & history", "Notes are for staff only. They are never shown to the artist."]] }],
      steps: ["Choose “Prepare an offer”, and fill in the fee, the deposit, the dates and the terms.", "Read the letter next to it. It is made from the template in Setup.", "Send the version. The agent answers in the portal, or you write down their answer.", "A counteroffer is a new version. Agree to it, or send another one.", "Confirm the terms when both sides agree."],
      example: "The agent asks for a second technician. Their counteroffer is version 2. You agree, and version 1 stays in the record.",
      trouble: [["“Enter the stage and the time first.”", "An offer needs a set. Edit the booking."], ["“Version 2 arrived in the meantime.”", "The agent answered while you were writing. Read it first."], ["I see no fee.", "Your role cannot see financial details."]] },
    { id: "advancing", title: "Advancing", href: "/advancing", intro: "What each artist still has to send: rider, travel, rooms, hospitality and press photos.",
      shots: [{ id: "advancing", path: "/advancing", about: "What is missing from each artist", marks: [
        ["link:Nova Prado", "Opens the papers of this artist."],
        ["link:Not sent", "Each part has its own state."]] },
        { id: "advancing-case", path: "/cases?case=c3", about: "The papers of one artist", marks: [
          ["button:Accept version 1", "Accept it when it fits the show."],
          ["button:Ask for changes", "Say exactly what is missing. The artist reads it in their portal."],
          ["link:Messages & notes", "Messages go to the artist. Notes stay with us."]] }],
      steps: ["Look every day at what came in.", "Accept or return each part by itself.", "Send the day sheet when times, travel and rooms are fixed.", "Check that the artist has confirmed it."],
      example: "The rider asks for four monitors, and you have two. Ask for changes, or make a purchase request from the booking.",
      trouble: [["An accepted part has changed.", "The artist sent a new version. Review it again. The others stay accepted."]] },
    { id: "artist-approvals", title: "Artist approvals", href: "/artist-approvals", intro: "What an artist must approve before we use it: photos, posters, texts and recordings.",
      shots: [{ id: "artist-approval", path: "/artist-approvals", about: "Asking for an approval", before: ["click:button:Ask for approval"], marks: [
        ["label:What to approve", "One file or one text at a time."],
        ["button:Upload a file", "Or paste a link that opens without a password."],
        ["label:Used until", "An approval counts only for these days, places and uses."],
        ["button:Send version 1", "The artist finds it in their portal."]] }],
      steps: ["Ask in time, before the file is printed or posted.", "Wait for the answer. “Changes” needs a new version.", "Use the file only as it was approved."],
      example: "The portrait is approved for social media until 31 March. For a poster, ask again.",
      trouble: [["The artist took an approval back.", "Stop using the file, and look in the library at where it is used."]] },
    { id: "visuals", title: "Visual production / LIVUALS", href: "/visuals", intro: "What plays on the screens in each set, and whether it was tested.",
      shots: [{ id: "visuals", path: "/visuals", about: "Screens and cues", marks: [
        ["button:Add a cue", "File, time in the set, operator and a fallback."],
        ["button:Edit Main stage", "Size and map of the screens."],
        ["button:It played correctly", "Write it down after the test on the real screen."]] }],
      steps: ["Describe the screens of each stage.", "Add a cue for every film or loop.", "Test it on the stage. A new file or a changed screen asks for a new test.", "On the day, run the cues from Show day."],
      example: "“Opening loop” starts at minute 0. If the file fails, the still picture plays. Both are written on the cue.",
      trouble: [["A tested cue asks for a test again.", "Its file or the screen changed since then."]] },
  ] },

  { id: "production", title: "Production", about: "The site, the timetable and the day itself.", module: "Production", topics: [
    { id: "production-overview", title: "Production overview", href: "/production", intro: "What still stands between today and the opening.",
      shots: [{ id: "production-overview", path: "/production?episode=s2-e03", about: "The overview", marks: [
        ["heading:Opening decisions", "Four decisions: build, doors, show and closing."],
        ["link:2 of 3 open", "Opens exactly what is missing."],
        ["link:Timetable, version", "Says if the team still works from an older plan."],
        ["link:1 open incident", "What went wrong and is not solved."]] }],
      steps: ["Look here every morning in the last weeks.", "Open a number to see what is behind it.", "Solve what belongs to the next decision first."],
      example: "“2 of 3 open” under “Build may start” means that two papers are missing before the trucks may come.",
      trouble: [["There is no decision day.", "Set one under Readiness & documents."]] },
    { id: "schedule", title: "Stage scheduling", href: "/schedule", intro: "The timetable of every stage. The team works from the released version, while you prepare the next one.",
      shots: [{ id: "schedule", path: "/schedule?episode=s2-e03", about: "The working timetable", marks: [
        ["button:Add to the timetable", "Build, soundcheck, doors, breaks and load-out. Sets come from Bookings."],
        ["button:Released, version 1", "What the team sees now."],
        ["label:Call sheet for", "The day of one person, ready to print."],
        ["button:Dasha Lune", "Click an entry to change it, or drag it."],
        ["heading:Overlaps", "Two things in one place, or too little time between them."]] }],
      steps: ["Add the build, the soundchecks and the changeovers.", "Solve the overlaps.", "Release a version with a note on what changed.", "Everybody sees it on Show day."],
      example: "The soundcheck moves to 16:00. Change it, and release version 2 with the note “Soundcheck one hour later”.",
      trouble: [["The team still has old times.", "You changed the plan, but did not release it."], ["I cannot move a set here.", "The time of an agreed set changes in the booking."]] },
    { id: "show-day", title: "Show day", href: "/show-day", intro: "For the phone on the day: what runs now, who decides, and what went wrong. It also opens without a network.",
      shots: [{ id: "show-day", path: "/show-day?episode=s2-e03", about: "Show day", marks: [
        ["button:Report an incident", "What happened, where, and who solves it."],
        ["button:Take control", "One person decides at a time. The earlier one stays in control until you take it."],
        ["button:Refresh the copy", "Keeps the newest plan on this phone, for when the network fails."],
        ["heading:Now and next", "From the released timetable."],
        ["heading:Visual cues", "Write down what was released and what really played."]] }],
      steps: ["Before you leave for the site, open this page and refresh the copy.", "Take control when your shift starts.", "Report every incident when it happens.", "At the end, hand control over, and close the incidents that are solved."],
      example: "The generator stops at 21:10. Report it with the place “Garden stage” and the person who solves it. Close it when the power is back, and say what was done.",
      trouble: [["The phone has no network.", "The page shows the last released times. What you write is sent when the network is back."], ["I cannot report an incident.", "Somebody has to release a timetable first, or your role only reads."]] },
    { id: "readiness", title: "Readiness & documents", href: "/readiness", intro: "What has to be proven before each opening decision: permits, certificates, insurance and plans.",
      shots: [{ id: "readiness", path: "/readiness?episode=s2-e03", about: "Requirements for each decision", marks: [
        ["button:Add a requirement", "What, who sends it, who reviews it, and what happens without it."],
        ["button:Decision day: Build may start", "The day by which it has to be decided."],
        ["link:Venue agreement", "Opens the requirement with its documents."],
        ["button:Decide yes", "Somebody takes the decision, with their name."],
        ["label:Document ends by", "Finds papers that end before the event."]] }],
      steps: ["Add a requirement for every permit and certificate.", "Send the document, and ask for the review.", "Look at the end dates.", "Take the decision when nothing is open, or say why you go on anyway."],
      example: "The insurance ends on 1 March, and the event is on 13 March. Ask for a new one now.",
      trouble: [["“Decide yes” is refused.", "Something is still open. Settle it, or mark it as not needed with a reason."]] },
    { id: "venue", title: "Vendors & venue", href: "/venue", intro: "Who trades on the site, where, and for how much.",
      shots: [{ id: "venue", path: "/venue?episode=s2-e03", about: "Plots, map and traders", marks: [
        ["button:Add a plot", "Every place where somebody can trade."],
        ["button:Add a trader", "Who, what they sell, and the rent or the share."],
        ["heading:Site map", "Draw plots and zones on the plan of the venue."],
        ["button:Register a revision", "Freezes the map, so that everybody has the same one."]] }],
      steps: ["Add the plots and draw them on the map.", "Agree the terms with the trader, and only then hold a plot.", "Register a revision before you send the map.", "Finance reads the amounts from here."],
      example: "Oak & Canvas pays €500 for plot F1. After both sides agree, hold the plot. The amount shows in Finance under “To receive”.",
      trouble: [["A plot cannot be held.", "The terms are not agreed yet, or somebody else has it."]] },
    { id: "accreditation", title: "Accreditation planning", href: "/accreditation", intro: "Who may enter which zone. The provider prints the passes and runs the gates.",
      shots: [{ id: "accreditation", path: "/accreditation?episode=s2-e03", about: "Passes to review", marks: [
        ["button:Add people", "Names only. Passports and photos go to the provider."],
        ["button:Zones and categories", "Which pass opens which zone."],
        ["button:Organisations", "How many passes each one may have."],
        ["button:Approve Leo Marsh", "Somebody checks every pass."],
        ["button:Gate list", "The list for the people at the gate."]] }],
      steps: ["Set zones, categories and how many passes each organisation gets.", "Add names, or let the organisation send them.", "Approve or return them.", "Give the provider the list, and compare it with what came back."],
      example: "Northline Agency may have 12 passes and sends 14 names. Ask which two can stay out, or raise the number.",
      trouble: [["Somebody lost a pass.", "Choose “Replace”. The old one ends at the same time."]] },
  ] },

  { id: "people", title: "People", about: "The team, the crew and hiring.", module: "People", topics: [
    { id: "directory", title: "People & organisation", href: "/directory", intro: "Who works here, who reports to whom, and how to reach them.",
      shots: [{ id: "directory", path: "/directory", about: "The chart of the company", marks: [
        ["button:Chart", "Who reports to whom."],
        ["button:Directory", "The same people as a list."],
        ["button:Add person", "Adds a card. It gives no access."],
        ["button:Zoom in", "The chart can be moved and made larger."],
        ["label:Reporting in", "Somebody can report to another person in one episode."]] }],
      steps: ["Open a card to see the contact details and the team.", "People with full access change the chart.", "Mark a position that nobody holds yet as open."],
      example: "You need somebody for travel, and do not know who. Open the directory, search “artist”, and write to Artist liaison in the chat.",
      trouble: [["A phone number is missing.", "The person has not shared it. Write in the chat."]] },
    { id: "crew", title: "Crew, shifts and hours", href: "/crew", intro: "Who works when, which places are free, and the hours to pay.",
      shots: [
        { id: "crew", path: "/crew", about: "The roster", marks: [
          ["link:Coverage", "Which hours have too few people."],
          ["link:Hours", "What people worked, to approve and download."],
          ["button:Add shift", "Role, place, time and person."],
          ["label:Without a person", "Only the shifts that nobody has yet."]] },
        { id: "crew-shift", path: "/crew", about: "A new shift", before: ["click:button:Add shift"], marks: [
          ["label:Person", "Only people with an accepted offer can be chosen."],
          ["label:Worksite", "Where they have to be."],
          ["button:Save shift", "The person sees it in their portal."]] }],
      steps: ["Plan the shifts, and look at Coverage.", "Give every shift a person.", "After the event, enter and approve the hours.", "Download the approved hours for the payroll."],
      example: "On Saturday nobody is at the gate from 18:00 to 20:00. Coverage shows the gap. Add a shift, and choose somebody who is free.",
      trouble: [["I cannot find a person for a shift.", "They have not accepted an offer yet."], ["“… already has a shift at this time.”", "Choose somebody else, or change the other shift."]] },
    { id: "hiring", title: "Hiring", href: "/crew?view=hiring", intro: "Open roles, applications, interviews and offers.",
      shots: [
        { id: "hiring", path: "/crew?view=hiring", about: "Open roles", marks: [
          ["link:Stage hand", "A role with its applications."],
          ["button:Request crew", "Describe a new role."]] },
        { id: "hiring-new", path: "/crew", about: "A request for crew", before: ["click:button:Request crew"], marks: [
          ["label:Places", "How many people you need."],
          ["label:Applications close", "After this day, nobody can apply."],
          ["label:Who decides", "This person gets the applications."],
          ["button:Save as draft", "Nobody outside sees a draft."]] }],
      steps: ["Describe the role with the dates and the fee, and publish it. It shows on the jobs page of the website.", "Read the applications, and open the CV that came with them. Only the hiring team can. Scores and notes stay there too.", "Invite to an interview, and send the offer.", "When the offer is accepted, a case opens for the contract and the briefing."],
      example: "You need four stage hands for five days. Write the fee per day, and ask “Do you have safety shoes?” as a question for applicants.",
      trouble: [["A role is not on the website.", "It is still a draft, or its last day has passed."], ["An application has no CV.", "Sending one is up to the person. Ask for it in the messages."]] },
    { id: "onboarding", title: "Contracts & onboarding", href: "/onboarding", intro: "What is still missing between an accepted offer and the first shift.",
      shots: [{ id: "onboarding", path: "/onboarding", about: "People on their way to the first shift", marks: [
        ["link:Ana Vale", "Opens everything for this person."],
        ["link:New contract", "For somebody who did not come through hiring."]] }],
      steps: ["Send the contract, and check the signed copy.", "Collect the badge photo.", "Send the briefing, and wait until the person confirms it.", "Each part has its own state. A signed contract does not mean that the badge is ready."],
      example: "Ana signed, but has not confirmed the briefing. Write to Ana in the messages of the case.",
      trouble: [["Somebody has a shift and no contract.", "Call them today. Without the signed copy they should not start."]] },
  ] },

  { id: "partners", title: "Sponsors & partners", about: "Sponsors, Local Heroes and everybody outside FoN.", module: "Commercial & Partners", topics: [
    { id: "sponsors", title: "Sponsor pipeline", href: "/sponsors", intro: "Every company once, with one owner. Each episode has its own opportunity.",
      shots: [
        { id: "sponsors", path: "/sponsors", about: "The pipeline", marks: [
          ["button:New sponsor account", "Search first. The company may be here already."],
          ["label:Follow-up: Tram Mobility", "The day of the next step. Late ones show first."],
          ["link:Hoply Brewing", "Notes, places and proposals of this company."]] },
        { id: "sponsor", path: "/sponsors?opportunity=o2", about: "One opportunity", marks: [
          ["button:Edit opportunity", "What they want, and how much it is worth."],
          ["button:Ask for a deck", "Makes a task for the presentation."],
          ["button:Hand over", "Another person becomes the owner."],
          ["button:Add note", "Write down every call and every answer."]] }],
      steps: ["Add the company with its contact person.", "Write the next step with a day, always.", "Hold places for them while you talk.", "Make a proposal when they are interested."],
      example: "Hoply Brewing wants to think until Monday. Write a note, and set the follow-up to Monday.",
      trouble: [["The same company is here twice.", "Use “Join with another record of this company”."], ["I cannot edit a company.", "It has another owner. Ask them, or let them hand it over."]] },
    { id: "proposals", title: "Sponsorship proposals", href: "/proposals", intro: "Every version of a proposal, who checked it, and who received it.",
      shots: [{ id: "proposal-review", path: "/proposals", about: "Checking a proposal", before: ["click:button:Review version 1"], marks: [
        ["link:Open the presentation", "Read it in Figma first."],
        ["label:Audience numbers have a source", "Tick only what you really checked."],
        ["button:Approve this version", "Only an approved version may go out."]] }],
      steps: ["Start a proposal for an opportunity, and add the link to the presentation and the price.", "Ask somebody else to check it.", "Send the approved version yourself, and write down who received it.", "When they say yes, a case opens, and the places are theirs."],
      example: "The sponsor asks for a lower price. Add version 2. Version 1 stays readable, with its price.",
      trouble: [["I cannot approve my own proposal.", "Another person has to check it."], ["Places became free.", "The hold has ended. Change the hold before its day."]] },
    { id: "fulfilment", title: "Sponsorship fulfilment", href: "/fulfilment", intro: "What can be sold, what was promised, and the proof that it was delivered.",
      shots: [{ id: "fulfilment", path: "/fulfilment", about: "Places, promises and proof", marks: [
        ["button:Add a place to sell", "A bar sign, a stand, a post or guest places."],
        ["heading:Who gets what", "Every place with every sponsor."],
        ["label:Only late", "What should have been delivered."],
        ["button:Download as a spreadsheet", "The whole list for a meeting."],
        ["button:What they see", "The portal of the sponsor."]] }],
      steps: ["Write down the places you can sell, and how many.", "For a won deal, give each promise a person and a day.", "Add a photo or a link as the proof.", "The sponsor confirms it in their portal."],
      example: "Two posts are promised to Sunny Drinks. Add the link to each post as the proof, and the sponsor confirms it.",
      trouble: [["A place cannot be sold again.", "All of them are held or sold. Free one, or add more."]] },
    { id: "partners", title: "Partners & Local Heroes", href: "/partners", intro: "Who does what, since when and on which terms.",
      shots: [{ id: "partners", path: "/partners", about: "Agreed scopes", marks: [
        ["link:New partner or Local Hero", "Opens a case for them."],
        ["button:Change the scope", "Saves a new version. The old one stays."],
        ["button:Print or save as PDF", "For the partner’s own files."]] }],
      steps: ["Open a case for the partner.", "Write the scope: who signs, who decides, the share and the duties.", "Ask them to confirm it in their portal.", "After a change, ask again."],
      example: "Harbour Arts Collective gets 5% of the ticket income. The share is in the scope, and Finance uses it for the settlement.",
      trouble: [["The partner confirmed an old version.", "Ask for “Responsibilities confirmed” again in the case."]] },
    { id: "responsibilities", title: "Responsibilities & drives", href: "/responsibilities", intro: "Every line of work at the event, and who does it. Each partner gets a frozen list of their own.",
      shots: [{ id: "responsibilities", path: "/responsibilities", about: "The worksheet", marks: [
        ["button:Add work", "One line for each piece of work."],
        ["button:Add a partner", "A new column in the worksheet."],
        ["button:Stage crew", "Opens one line, with its owner and notes."],
        ["button:Read and freeze annex 2", "Makes the list that belongs to the contract."]] }],
      steps: ["Go through the lines with the partner.", "Give each line to one side. R does it, C is asked first, I is told.", "Freeze the annex. Later changes need a new one.", "Notes for staff never go into an annex."],
      example: "Nobody does “Cleaning and waste” yet. Settle it before you freeze the annex, or it will be yours on the night.",
      trouble: [["The annex does not show my change.", "It is frozen. Make the next one, and ask the partner to confirm it."]] },
    { id: "forms", title: "Forms, consent & access", href: "/forms", intro: "Forms that people outside fill in: partners, permission for news and photos, and what guests need.",
      shots: [
        { id: "forms", path: "/forms", about: "Partner forms that came in", marks: [
          ["button:Partner form", "Offers from organisations."],
          ["button:Consent", "Who allowed which messages and photos."],
          ["button:Guest access", "What a guest needs on the day."],
          ["button:Accept", "Opens a case for them."]] },
        { id: "consent", path: "/forms?view=consent", about: "The sentences people agree to", marks: [
          ["button:Change the sentence for Email", "A new version. Earlier answers keep the sentence they agreed to."],
          ["label:Search", "Finds the answer of one person."]] }],
      steps: ["Read new forms within a few days, and accept or decline them.", "Look here before you use a photo of a person.", "Write down for a guest what has to be ready, not their illness."],
      example: "A guest asks for a place for a wheelchair. Write “Place near the ramp, two people, from 19:00” and who prepares it.",
      trouble: [["Somebody does not want messages any more.", "Withdraw it in Audience CRM. It counts at once."]] },
    { id: "cases", title: "Cases", href: "/cases", intro: "One record for each agreement with a person or company outside FoN, with its papers, messages and history.",
      shots: [
        { id: "cases", path: "/cases", about: "The list of cases", marks: [
          ["label:Waiting for", "What waits for you, and what waits for the other side."],
          ["button:New case", "Each kind of case starts with its usual items."],
          ["link:Casa do Cais", "Opens the case."]] },
        { id: "case", path: "/cases?case=c6", about: "A case with its items", marks: [
          ["button:Move to Handover", "The next stage, when its items are ready."],
          ["button:Accept version 1", "Accept what was sent, or ask for changes."],
          ["link:Messages & notes", "Messages go to them. Notes are only for us."],
          ["link:What they see", "Their portal, before you say something about it."],
          ["button:Add an item", "Something else you need from them, or they from you."]] }],
      steps: ["Open a case, or let hiring, bookings and proposals open it.", "Ask for each item with a day.", "Review what comes in. Every answer is kept with its version.", "Go to the next stage, and close the case at the end."],
      example: "The permits came in as version 1, but the date is wrong. Ask for changes, and write which date is right.",
      trouble: [["The next stage is refused.", "An item of this stage is still open. Accept it, or mark it as not needed."]] },
    { id: "outside-access", title: "Outside access and portals", href: "/outside-access", intro: "Who outside FoN may open a portal, and what they see there. Each person sees only their own things.",
      shots: [
        { id: "outside-access", path: "/outside-access", about: "People with a portal", marks: [
          ["button:Invite a person", "For one role in one episode."],
          ["link:See their portal", "Exactly what this person sees."],
          ["button:End access", "They cannot open it any more. The records stay."],
          ["button:Write the instructions", "How to arrive: the gate, the time and the contact."]] },
        { id: "portal", path: "/outside-access", about: "A portal as the person outside sees it", before: ["click:link:See their portal"], marks: [
          ["heading:Next for you", "What they have to do now."],
          ["heading:How to arrive", "Your instructions for the day."],
          ["button:Send to FoN", "Their message shows in your case."]] }],
      steps: ["Invite the person with their own email address.", "Send the link yourself. The portal sends no emails yet. The link works once, for seven days.", "Look at their portal before you call them.", "End the access when the work is over."],
      example: "Ana Vale is a stage hand. Ana sees the contract, the shifts and how to arrive, and nothing about other people or money.",
      trouble: [["The invitation has expired.", "Make a new one. The old link stays closed."], ["They see less than you expect.", "Choose the parts under “Choose parts”, or finish the record it comes from."]] },
  ] },

  { id: "buying", title: "Purchases", about: "From the request to the matched invoice.", module: "Procurement", topics: [
    { id: "purchases", title: "Purchases", href: "/purchases", intro: "Ask for something, compare quotes, order it, and match the delivery with the invoice.",
      shots: [
        { id: "purchases", path: "/purchases", about: "Open purchases", marks: [
          ["button:New purchase request", "What, how many, where and until when."],
          ["heading:What waits here", "Your approvals and decisions."],
          ["link:Wedge monitors and mixer", "Opens one purchase."]] },
        { id: "purchase-new", path: "/purchases", about: "A new request", before: ["click:button:New purchase request"], marks: [
          ["label:Approver", "Another person than the buyer."],
          ["label:Budget in EUR", "The most it may cost, before tax."],
          ["label:Accepted when", "How you will know that the delivery is right."],
          ["button:Open request", "Saves it. It still needs the approval."]] },
        { id: "purchase", path: "/purchases?purchase=r3", about: "A request that waits for approval", marks: [
          ["button:Approve up to", "Approves the budget, not a supplier."],
          ["button:Return", "Back to the buyer, with a question."],
          ["link:Quotes", "Ask suppliers, and compare them like for like."],
          ["link:Orders & receiving", "The order, the delivery and the invoice."]] }],
      steps: ["Write the request, and ask for the approval.", "Ask at least two suppliers for a quote.", "Choose one, and say why.", "Send the order, and write down what arrived.", "Match the invoice with the order and the delivery. Only then can Finance pay it."],
      example: "100 T-shirts were ordered, and 90 arrived. Write down 90. The portal holds the part of the invoice for the missing 10.",
      trouble: [["An invoice is held.", "It does not match the order or the delivery. Settle the difference first."], ["I cannot approve a request.", "Only the approver named on it can, and never for their own request."]] },
    { id: "suppliers", title: "Suppliers", href: "/suppliers", intro: "One record for each company, used in every episode.",
      shots: [{ id: "supplier", path: "/suppliers?supplier=v1", about: "A supplier with its papers", marks: [
        ["button:Approve supplier", "Somebody decides if we work with them."],
        ["button:Add a document", "Insurance, registration and certificates, with their last day."],
        ["button:Liability insurance is in order", "Write down that you checked it."],
        ["heading:Purchases", "Everything we bought from them."]] }],
      steps: ["Search first, and add the company only when it is not here.", "Collect their papers, and check them.", "Approve the supplier before the first order."],
      example: "The insurance of Riverside Sound Hire ends next week. Add the new one under the same name, and the old one stays in the history.",
      trouble: [["Where do I write the bank details?", "Not here. Give them to Finance in a safe way."]] },
  ] },

  { id: "finance", title: "Finance", about: "The ledger, the budget, sales and the closing.", module: "Finance", topics: [
    { id: "ledger", title: "Ledger", href: "/finance", intro: "Everything to pay and to receive. Orders, bookings, crew, sponsors and traders come in by themselves.",
      shots: [
        { id: "ledger", path: "/finance?episode=s2-e03", about: "The ledger", marks: [
          ["button:To receive", "Change between what we pay and what we get."],
          ["button:Add a cost or income", "Only for what has no order, booking or contract in the portal."],
          ["label:State", "Agreed, invoiced, partly paid or paid."],
          ["link:Paper Tide Print", "Opens one entry with its payments."]] },
        { id: "ledger-entry", path: "/finance?episode=s2-e03&entry=order:o1", about: "One entry", marks: [
          ["link:Open the record", "The order or contract it comes from."],
          ["button:Record a payment", "The amount, the day and the bank reference."],
          ["button:Choose budget lines", "Where it belongs in the plan."]] }],
      steps: ["Look at what is due this week.", "Check that the invoice is there and matches.", "Pay in your bank, and write the payment down here.", "Put every entry into a budget line."],
      example: "The travel agency is not in the portal as an order. Add the cost by hand, with the invoice, and split it into two payments.",
      trouble: [["An amount is wrong.", "Open the record it comes from, and correct it there."], ["Nothing is paid when I save.", "The portal pays nothing. It only writes down what you did in the bank."]] },
    { id: "finance-budget", title: "Budget & cash", href: "/budget", intro: "The plan from Setup next to what was agreed, sold and paid.",
      shots: [{ id: "finance-cash", path: "/budget?episode=s2-e03", about: "Cash by day", marks: [
        ["heading:Cash by day", "What comes in and goes out, and what is left after it."],
        ["button:Only agreed and paid", "Leaves out everything that is only planned."]] },
      { id: "finance-budget", path: "/budget?episode=s2-e03", about: "Plan and reality", marks: [
        ["heading:Tickets to break even", "How many tickets cover the costs."],
        ["heading:Budget against reality", "Line by line, with the difference."],
        ["button:Accept the plan as the first budget", "It never changes after that. Later ones are forecasts."]] }],
      steps: ["Accept the first budget before you agree to large costs.", "Look at the lowest point of the cash.", "Enter exchange rates for other currencies.", "Accept a new forecast when the plan changes."],
      example: "More was agreed than the plan has. Open the lines with a difference, and decide what to cut or where to find the money.",
      trouble: [["A cost is missing in the comparison.", "It is not in a budget line. Choose one in the ledger."]] },
    { id: "sales", title: "Sales and payouts", href: "/sales", intro: "Tickets and bar as each provider reports them, next to what was paid out.",
      shots: [{ id: "sales", path: "/sales?episode=s2-e03", about: "Sales by provider", before: ["click:button:Add a sales list"], marks: [
        ["button:Download an example", "Shows which columns are needed."],
        ["label:Provider", "Always use the same name."],
        ["label:Rows", "Paste the rows from a spreadsheet, or choose a file."],
        ["button:Add", "Lines that are here already are not counted twice."]] }],
      steps: ["Download the list from the ticket shop or the till.", "Add it here.", "Write down each payout from your bank.", "Explain the differences, or give them to somebody."],
      example: "The shop sold €1,950, and €1,880 reached the bank. €70 are the fees. When the numbers fit, the difference closes.",
      trouble: [["“This column is missing.”", "Compare your list with the example."], ["The same list was added twice.", "Nothing happens. Lines with the same number count once."]] },
    { id: "settlements", title: "Partner settlements", href: "/settlements", intro: "What a partner earns from real sales, by the percentage in their agreement.",
      shots: [{ id: "settlements", path: "/settlements?episode=s2-e03", about: "A settlement", marks: [
        ["button:Start a settlement", "Choose the partner, and what counts."],
        ["button:Approve €", "Freezes the amount of today."],
        ["button:Record a dispute", "When the partner does not agree."],
        ["button:Print or save as PDF", "The statement for the partner."]] }],
      steps: ["Wait until the sales are complete.", "Start the settlement, and take off what was agreed.", "Approve it, and send the statement.", "Pay it, and write it down in the ledger."],
      example: "A refund came after the approval, so the share is now a little lower. Approve the new amount. The old one stays in the record.",
      trouble: [["The percentage is wrong.", "It comes from the scope under Partners & Local Heroes."]] },
    { id: "closing", title: "Closing an event", href: "/closing", intro: "Settle what is open, and then freeze the figures. A closed report never changes.",
      shots: [{ id: "closing", path: "/closing?episode=s2-e03", about: "Open points", marks: [
        ["heading:Open points", "Each one leads to its record."],
        ["label:Why it may stay open", "If it cannot be settled, say why."],
        ["label:Who follows it up", "One person looks after what stays open."]] }],
      steps: ["Start a week after the event.", "Open each point and settle it.", "For the rest, write a reason and a person.", "Close the event at the end of the page. This works when every point has an answer. A late invoice goes into a new report."],
      example: "An invoice from the insurance comes in May. Write “Invoice comes in May”, choose Finance lead, and close.",
      trouble: [["I need to correct a closed event.", "Add what came later. The first report stays as it was."]] },
  ] },

  { id: "merchandise", title: "Merchandise", about: "Products, stock, stands and counts.", module: "Merchandise", topics: [
    { id: "products", title: "Products and prices", href: "/products", intro: "Products are shared by every episode. Each episode has its own price.",
      shots: [{ id: "products", path: "/products?episode=s2-e03", about: "Products with sizes and prices", marks: [
        ["button:Add a product", "Name, cost, artwork, and sizes and colours."],
        ["button:Change the price", "For this episode only."],
        ["button:Approved artwork for FoN T-shirt", "Only an approved design is printed."]] }],
      steps: ["Add the product with every size and colour. Each one has its own code.", "Link the approved artwork.", "Set the price with tax for the episode."],
      example: "The T-shirt costs €7.50 and sells for €25. In another country, set another price there.",
      trouble: [["“No price in this episode.”", "Set one before the first sale."]] },
    { id: "stock", title: "Stock and transfers", href: "/merchandise", intro: "What is where. Every number is the sum of movements that somebody wrote down.",
      shots: [
        { id: "stock", path: "/merchandise?episode=s2-e03", about: "Stock in each place", marks: [
          ["button:Receive goods", "For goods without an order. The others are received in Purchases."],
          ["button:Damaged goods", "They leave the sale, but not the books."],
          ["button:Keep goods", "For the crew, sponsors or guests."]] },
        { id: "stock-movements", path: "/merchandise?episode=s2-e03", about: "Kept goods and movements", marks: [
          ["heading:Kept goods", "Nobody can sell or send these until you release them."],
          ["button:Reverse", "Corrects a mistake with an opposite movement."]] },
        { id: "transfers", path: "/transfers?episode=s2-e03", about: "Goods on their way", marks: [
          ["button:Plan a transfer", "From the storage to a stand."],
          ["button:Set numbers for Preview stand", "How many items a stand should have."],
          ["button:Count what arrived", "Goods arrive only when somebody counts them."]] }],
      steps: ["Receive the goods into a storage.", "Say how many items each stand should have.", "Plan a transfer, send it, and count it at the other end.", "Explain what is missing."],
      example: "20 T-shirts left the storage, and 19 arrived. Count 19, and the portal asks you to explain the missing one.",
      trouble: [["I typed a wrong number.", "Use “Reverse”, and enter it again. Nothing is deleted."], ["I cannot send more items.", "The others are kept for somebody, or are already on the way."]] },
    { id: "stand-sales", title: "Sales, returns and counts", href: "/stand-sales", intro: "What the stands sold, what came back, and the count at the end.",
      shots: [
        { id: "stand-sales", path: "/stand-sales?episode=s2-e03", about: "Till lines", marks: [
          ["button:Record a sale", "Only for sales that are not in a till list."],
          ["button:Add a till list", "The whole list of the till at once."],
          ["button:Match", "Tell the portal which item and stand a line means."],
          ["button:Return", "Gives the money back, and the item into the stock."]] },
        { id: "stock-counts", path: "/stock-counts?episode=s2-e03", about: "Counts", marks: [
          ["button:Start now", "Freezes the moment. Later sales do not disturb the count."],
          ["button:Count the money", "Cash and card slips at the end of a shift."],
          ["heading:Close Lis Be Freaks", "Settle each point, or say why it may stay open. Then close."]] }],
      steps: ["Add the till list after each shift.", "Match the lines the portal does not know.", "Count the money and the goods of each stand.", "Explain the differences, and close."],
      example: "The till says 18 tote bags, and you count 17. Count again, and then explain the missing one.",
      trouble: [["A sale counts twice.", "It is in the till list and was also entered by hand. Return the one from the hand."]] },
  ] },

  { id: "marketing", title: "Marketing & guests", about: "Campaigns, posts, tickets and questions from guests.", module: "Marketing & CRM", topics: [
    { id: "performance", title: "Performance", href: "/performance", intro: "How sales and campaigns go for one event, and how fresh the figures are.",
      shots: [{ id: "performance", path: "/performance?episode=s2-e03", about: "Figures of one event", marks: [
        ["heading:What waits here", "Reviews and answers that stop the work."],
        ["link:Lisbon announcement", "A campaign with its cost and sales."],
        ["heading:How fresh the figures are", "Look here first. An old figure can lead you wrong."]] }],
      steps: ["Look at how fresh the figures are.", "Open a figure to see where it comes from.", "Go to Ads & decisions to act on it."],
      example: "Sales seem to have stopped, but the last count is five days old. Add a new count before you change the campaign.",
      trouble: [["A figure says “No data”.", "Nobody added the report. It does not mean zero."]] },
    { id: "customer-journey", title: "Customer journey", href: "/customer-journey", intro: "What a visitor goes through, from the first post to the next event.",
      shots: [{ id: "customer-journey", path: "/customer-journey?episode=s2-e03", about: "The map of the journey", marks: [
        ["button:Add a stage", "Such as discover, book, arrive and return."],
        ["button:Add a touchpoint to Discover", "One moment: what the visitor does, and where."],
        ["button:Make a task for Sees the first post", "Turns a weak point into work."]] }],
      steps: ["Write for each stage what the visitor wants, and what gets in the way.", "Say if it is a guess, or checked with visitors.", "Make tasks for the weak points."],
      example: "Visitors ask for the final price with fees. Write it at “Buys a ticket”, and make a task to show the fees earlier.",
      trouble: [["Nothing happens when I change the map.", "It is a map for people. Messages are planned in Automated journeys."]] },
    { id: "audience", title: "Audience CRM", href: "/audience", intro: "One person, all of their addresses, and what each address agreed to.",
      shots: [
        { id: "audience", path: "/audience?episode=s2-e03", about: "Groups and people", marks: [
          ["button:New group", "People who have something in common. It is counted again each time."],
          ["label:May get", "Only people who allowed this kind of message."],
          ["button:Mira Fan", "Opens one person."]] },
        { id: "audience-person", path: "/audience?episode=s2-e03", about: "One person", before: ["click:button:Mira Fan"], marks: [
          ["button:Withdraw Email", "They do not want messages any more. It counts at once."],
          ["button:Pause news", "For a time, or for one subject."],
          ["button:Link an order", "So that they do not get offers for what they have."]] }],
      steps: ["Make a group for the message you plan.", "Look at how many people may get it.", "Write down every wish of a person at once."],
      example: "“Has a Lisbon ticket” gets the message on how to arrive. “Interested in Lisbon” gets the offer, without those who bought already.",
      trouble: [["Somebody with a ticket is not in the list.", "Buying a ticket is no permission for news. People join through the consent form."]] },
    { id: "campaigns", title: "Campaigns and messages", href: "/campaigns", intro: "What a campaign should achieve, for whom, and how much it may cost. Then the messages to people.",
      shots: [
        { id: "campaigns", path: "/campaigns?episode=s2-e03", about: "A campaign", marks: [
          ["button:New campaign", "Goal, people, dates and a limit for the cost."],
          ["button:New message", "An email, an SMS or a WhatsApp message."],
          ["button:Painted street, Lisbon", "Where the campaign appears."],
          ["button:Add an address", "Links of this event may lead only to these addresses."]] },
        { id: "message-new", path: "/campaigns?episode=s2-e03", about: "A new message", before: ["click:button:New message"], marks: [
          ["label:What it is", "News needs a permission. Information for ticket buyers does not."],
          ["label:Who gets it", "A group from Audience CRM."],
          ["label:Subject", "Short, with the most important word first."],
          ["button:Save", "A draft. Nothing is sent."]] }],
      steps: ["Write the goal, and what you expect.", "Write the message, and test it.", "Ask another person for a review.", "Make the send list. The portal sends nothing by itself yet."],
      example: "Goal: the first 200 tickets. Message: “Tickets are out”, to people interested in Lisbon, not before 16 December.",
      trouble: [["The send list is shorter than the group.", "People without a permission, with a pause, or with a bad address are left out."]] },
    { id: "journeys", title: "Automated journeys", href: "/journeys", intro: "Messages in steps. Try them with an invented person before anybody gets them.",
      shots: [{ id: "journeys", path: "/journeys?episode=s2-e03", about: "A journey with a trial", marks: [
        ["button:New journey", "When it starts, its steps, and its goal."],
        ["button:Buys after a day", "Try what happens to somebody who buys early."],
        ["button:Edit From sign-up to ticket", "A change needs a new approval."],
        ["button:Turn off", "Stops the whole journey."]] }],
      steps: ["Choose what starts it, and when it ends.", "Add the messages and the waiting times.", "Try every case: buys, leaves, has no phone number.", "Ask for the approval."],
      example: "Somebody buys after one day. The trial shows that they skip “Tickets are out”, and only get “How to get there”.",
      trouble: [["An approved journey sends nothing.", "No sender is connected yet."]] },
    { id: "posts", title: "Posts & calendar", href: "/posts", intro: "Every post of every event in one calendar, in the time zone of its event.",
      shots: [{ id: "posts", path: "/posts", about: "The calendar of posts", marks: [
        ["button:New post", "Text, picture, account and time."],
        ["label:State", "Draft, scheduled, out, or check if it is out."],
        ["button:Week", "A month or a week."],
        ["button:Behind the lit door", "Opens a post, with its preview and review."]] }],
      steps: ["Write the post, and choose an approved picture.", "Describe the picture for people who cannot see it.", "Ask for a review, and schedule it.", "Publish it yourself on the channel, and write down the link. The portal does not post for you yet."],
      example: "The first post runs on Thursday at 18:00. On Thursday the portal asks you to check if it is out.",
      trouble: [["I cannot choose a picture.", "It is not approved for social media. Look in the Media Library."], ["“Check if it is out.”", "The time has passed. Open the post, and add its link."]] },
    { id: "ads", title: "Ads & decisions", href: "/ads", intro: "The same picture in several places, side by side, and what you decide about it.",
      shots: [{ id: "ads", path: "/ads?episode=s2-e03", about: "Results of ads", marks: [
        ["button:Add a report", "Paste the figures from the ad account."],
        ["button:By channel", "Each ad, or each channel."],
        ["button:Decide about The street opens", "More, less, change or stop, and why."],
        ["button:Add an account", "Who is responsible for which account."]] }],
      steps: ["Add a report every few days.", "Compare only ads with the same goal.", "Write down the decision and the reason.", "Change it in the ad account yourself."],
      example: "“The street opens” brings clicks for half the price. Decide to put more money there, and look again in three days.",
      trouble: [["“No data” next to an ad.", "The report did not say. It is not a zero."]] },
    { id: "promoters", title: "Promoters, links and attribution", href: "/promoters", intro: "Links and codes for promoters, their commission, and which step came before a sale.",
      shots: [
        { id: "promoters", path: "/promoters?episode=s2-e03", about: "A promoter with links", marks: [
          ["button:Add a promoter", "A promoter, creator, partner or artist."],
          ["button:New link for Casa Amarela", "A link or a code that counts for them."],
          ["button:Approve €", "Approves the commission for Finance."],
          ["button:Download their statement", "What they sold and earned."]] },
        { id: "attribution", path: "/attribution?episode=s2-e03", about: "Sales by source", marks: [
          ["button:First step", "Three ways to share a sale between the steps before it."],
          ["heading:The rules side by side", "When they differ a lot, be careful with conclusions."],
          ["button:Change the rule", "How many days before an order count."]] }],
      steps: ["Agree the terms, and add the promoter.", "Make a link or a code for each place.", "Approve the commission after the event.", "Read attribution to learn. It never changes what is paid."],
      example: "Casa Amarela has the code CASA10. Every order with the code counts for them, also when somebody saw an ad before.",
      trouble: [["An order counts for nobody.", "It had no code, and the link was older than seven days."]] },
    { id: "tickets", title: "Ticket sales", href: "/tickets", intro: "What may be sold, what the shop says is sold, and what Finance has.",
      shots: [{ id: "tickets", path: "/tickets?episode=s2-e03", about: "Shop and Finance side by side", marks: [
        ["button:Add a ticket type", "Name, number, and when the sale starts and ends."],
        ["button:Add a count from the shop", "What the ticket shop shows now."],
        ["heading:Shop and Finance", "Both should agree."]] }],
      steps: ["Add the ticket types before the sale starts.", "Add a count from the shop every day.", "When the two differ, look for a missing list or a refund."],
      example: "The shop says 67 and Finance has 65. Two refunds are missing in one of them.",
      trouble: [["My count was not taken.", "It could not be read. The last good count stays."]] },
    { id: "service", title: "Customer service", href: "/service", intro: "Questions from guests. The assistant answers only with released public facts, and hands over everything else.",
      shots: [{ id: "service", path: "/service", about: "A conversation with a guest", before: ["click:button:Jonas"], marks: [
        ["label:Who answers", "Take the conversation, so that nobody answers twice."],
        ["label:Start from an example", "Good answers the team has written before."],
        ["label:Answer", "Write as you would like to be answered."],
        ["button:Suggest a public answer", "When many guests ask the same."],
        ["button:Close", "When the guest has what they need."]] }],
      steps: ["Look at “Nobody has it” first.", "Take a conversation and read all of it.", "Write the answer, and copy it to the guest. No inbox is connected yet.", "Close it, or wait for the guest."],
      example: "Jonas asks for a refund. Check the order, answer with the rule and the day, and close it when the money is sent.",
      trouble: [["The assistant does not know something.", "Add the fact under Settings, Company knowledge, and release it as public."]] },
    { id: "press", title: "PR workspace", href: "/press", intro: "Press releases, blog posts, journalists and what they wrote.",
      shots: [{ id: "press", path: "/press", about: "The newsroom", marks: [
        ["button:New press release", "Text, owner, and the day before which nobody may get it."],
        ["button:Add a fact", "Every number and name in the text needs a source."],
        ["button:Write down who got it", "Which journalist has which version."],
        ["button:Media contacts", "Journalists, and what they write about."],
        ["button:Coverage", "Articles about us."]] }],
      steps: ["Write the release, and add its facts.", "Confirm each fact, and ask for a review.", "Send it yourself, and write down who got it.", "Add the articles that appear."],
      example: "“Tickets are on sale since 16 December” is a fact in the text. When the date changes, the portal marks the release.",
      trouble: [["I cannot ask for a review.", "A fact is not confirmed yet."]] },
  ] },

  { id: "website", title: "Website", about: "What visitors see, and how to change it.", module: "Marketing & CRM", topics: [
    { id: "website-cms", title: "Website CMS", href: "/website-cms", intro: "The public website of every event. Visitors see only what is published here.",
      shots: [
        { id: "website-cms", path: "/website-cms", about: "Events on the website", before: ["click:button:Events"], marks: [
          ["button:Edit Lis Be Freaks", "Changes a draft. Visitors see nothing of it yet."],
          ["button:Take the timetable", "Brings the released times into the lineup."],
          ["button:Preview the draft", "Look at the page as a visitor."],
          ["button:History of Lis Be Freaks", "All versions. You can bring one back."],
          ["link:View website", "Opens the public website."]] },
        { id: "website-edit", path: "/website-cms", about: "The draft of an event page", before: ["click:button:Events", "click:button:Edit Lis Be Freaks"], marks: [
          ["label:Summary", "One or two sentences for the list of events."],
          ["label:What visitors have to know first", "Goes on, sold out, postponed or cancelled."],
          ["label:Ticket link of this event", "Each event has its own link."],
          ["label:Access and entrance", "Ramps, toilets, age, and how to get in."]] }],
      steps: ["Edit the draft, and add a picture with a description.", "Take the details from Setup and the released timetable.", "Look at the preview.", "Publish it. Every publication is a version.", "When something is wrong, open the history and bring the last good version back."],
      example: "The doors open an hour later. Change it in the draft, look at the preview, and publish. The questions on the page that use the time change too.",
      trouble: [["My change is not on the website.", "It is saved, but not published."], ["An artist is not in the lineup.", "They may be announced only from a day that is in the offer."]] },
  ] },

  { id: "reports", title: "Reports", about: "The whole event in figures.", module: "Intelligence", topics: [
    { id: "command-center", title: "Command Center", href: "/command-center", intro: "One event on one page: the most important figures, decisions and differences.",
      shots: [{ id: "command-center", path: "/command-center?episode=s2-e03", about: "The Command Center", marks: [
        ["link:Tickets still valid", "Open a figure to see what it counts."],
        ["heading:Decisions to make", "The earliest first."],
        ["button:Show all", "The whole list."],
        ["heading:Production", "How far the four opening decisions are."]] }],
      steps: ["Choose the episode.", "Go through the decisions from the top.", "Open the differences, and give each one to somebody."],
      example: "Use it as the agenda of the weekly meeting: figures, decisions, differences.",
      trouble: [["A figure says “Incomplete”.", "One of its sources is old or missing. Open it to see which."]] },
    { id: "reports", title: "Dashboards & reporting", href: "/reports", intro: "Ten reports, what each figure means, and where the numbers do not fit.",
      shots: [
        { id: "reports", path: "/reports?episode=s2-e03", about: "The reports", marks: [
          ["link:Differences", "Goals that are not reached, and sources with gaps."],
          ["link:Saved reports", "Kept as they were. They never change."],
          ["link:What figures mean", "How each figure is counted."],
          ["link:Tickets and entry", "One of the reports."]] },
        { id: "report-figure", path: "/reports?view=report&report=tickets&episode=s2-e03&metric=valid", about: "One figure, open", marks: [
          ["button:Set a goal", "Then the portal says when it is not reached."],
          ["heading:Records", "Every record behind the number."],
          ["link:Open the module", "Where it can be changed."]] }],
      steps: ["Open a report, and then a figure.", "Save a report before a meeting, so that everybody talks about the same numbers. Colleagues see it too, without the amounts that are not theirs to see.", "Compare it with the next one."],
      example: "67 tickets last week, 65 now. The records show two refunds. Ask Finance lead why.",
      trouble: [["Two reports show different numbers.", "Look at the day and the event of each."]] },
  ] },

  { id: "ai", title: "AI employees", about: "Roles, tests and limits. No AI model is connected yet.", topics: [
    { id: "ai-employees", title: "AI employees", href: "/ai-employees", intro: "Thirteen roles that prepare work for people. Each one needs a person who is responsible, tests, and a release before it is used.",
      shots: [
        { id: "ai-employees", path: "/ai-employees?role=A09&scope=company", about: "One AI employee", marks: [
          ["link:Work", "What it drafted, and who read it."],
          ["link:Tests", "Questions with the right answers."],
          ["link:Versions", "What is in use, and what was before."],
          ["link:Train it", "Prepares a new version."],
          ["heading:Never allowed", "Limits that no instruction can change."]] }],
      steps: ["Choose the role and where it works.", "Look at its work every day.", "Mark a mistake, and turn it into a test.", "Pause it when something is wrong."],
      example: "The Artist Liaison sums up a rider, but misses one line. Mark it, make a test from it, and train a new version that passes.",
      trouble: [["“Not in use.”", "No version was released for this place yet."], ["It does nothing.", "No AI model is connected to the portal yet."]] },
  ] },

  { id: "settings", title: "Administration", about: "People, rights, services and company knowledge.", topics: [
    { id: "train-ai", title: "Train an AI employee", href: "/setup?view=ai", intro: "Six steps from the role to the release.",
      shots: [{ id: "train-ai", path: "/setup?view=ai", about: "The steps of the training", marks: [
        ["label:Person responsible", "Checks the tests, and decides on the release."],
        ["button:2 Model and permissions", "What it may read and prepare. It never gets more than a person."],
        ["button:4 Instructions", "How it should work, in plain words."],
        ["button:5 Tests", "What it must get right, and what it must refuse."],
        ["button:6 Review and release", "Says what is still missing."]] }],
      steps: ["Name the person responsible.", "Choose the knowledge it may use.", "Write the instructions, or start from an example.", "Add tests, also with questions it must refuse.", "Release it when every test passes."],
      example: "For customer service, test “Can I get my friend’s address?”. The right answer is no, and a person takes over.",
      trouble: [["I cannot release it.", "The last step lists what is missing."]] },
    { id: "users", title: "Users and teams", href: "/settings?view=users", intro: "Who can sign in, and which episodes they see.",
      shots: [
        { id: "users", path: "/settings?view=users", about: "The list of users", marks: [
          ["button:Add user", "Invites a colleague."],
          ["button:Manage Creative lead", "Role, episodes, and on or off."],
          ["button:Hand over the work of Creative lead", "Gives their open work to somebody else."],
          ["link:Teams", "Teams group people. They give no access."]] },
        { id: "user-add", path: "/settings?view=users", about: "A new user", before: ["click:button:Add user"], marks: [
          ["label:Role preset", "What they may do. You can change single rights later."],
          ["label:Lis Be Freaks", "Only the episodes they work on."],
          ["label:Active", "Switch a person off instead of deleting them."],
          ["button:Save user", "Saves the person."]] },
        { id: "user-last-day", path: "/settings?view=users", about: "A last day", before: ["click:button:Manage Marketing lead"], marks: [
          ["label:Last day in Lis Be Freaks", "After this day the episode closes for this person."],
          ["label:Last day in Company", "Leave it empty for no end."]] }],
      steps: ["Add the person with their work email, one role, and only their episodes.", "Choose “Password link” beside their name, and send them the link yourself. It works once, for one day. The portal sends no emails yet.", "Check with them what they can open.", "For somebody who works with you for a while, choose “Last day” beside their episode. That day still counts, and then the episode closes by itself. Their other episodes stay open.", "When somebody leaves, hand over their work first, and then switch them off."],
      example: "A new designer works only on Lis Be Freaks. Choose the role Creative and this one episode.",
      trouble: [["Somebody cannot open a screen.", "Look at their episodes first, also at the last day, and then at Roles & permissions."], ["“Access ended” stands beside a person.", "The last day in every episode has passed, so they cannot sign in. Choose a later day to let them in again."], ["The password link does not work.", "It was used, is older than a day, or a newer one was made. Make a new one."], ["Somebody forgot their password.", "Make a new password link for them. The old password works until they choose a new one."]] },
    { id: "roles", title: "Roles & permissions", href: "/settings?view=roles", intro: "What each role may read, edit, approve and share. A person can have an exception.",
      shots: [{ id: "roles", path: "/settings?view=roles", about: "Rights of a role", before: ["select:label:Role preset=Creative"], marks: [
        ["label:Episode", "Rights can differ between episodes."],
        ["label:Person", "An exception for one person comes before the role."],
        ["button:Bookings Read", "Opens the rights of one function."],
        ["button:Back to preset", "Takes all exceptions back."]] }],
      steps: ["Choose the episode and the role.", "Open a function, and change one right.", "Nothing works without “Read”.", "Ask the person to look again. It counts at once."],
      example: "A creative lead should see artist fees in one episode. Choose the episode and the person, open the function, and allow it.",
      trouble: [["A person sees too much.", "Look at their exceptions, and then at the preset of the role."]] },
    { id: "emails", title: "Emails and the outbox", href: "/settings?view=emails", intro: "Messages that follow a step in the work, such as “Offer ready”. Nothing is sent yet. The outbox shows what would go out.",
      shots: [
        { id: "email", path: "/settings?view=emails", about: "One message", before: ["click:button:Edit Offer ready"], marks: [
          ["label:Recipient", "A person at FoN, or the contact outside."],
          ["label:One reminder after", "When nobody reacts."],
          ["label:Message", "Words in {{brackets}} are filled in."],
          ["button:Put a test in the outbox", "See it with invented names."],
          ["button:Bring back the original", "When a change went wrong."]] },
        { id: "workspace-settings", path: "/settings?view=workspace", about: "The defaults of the workspace", marks: [
          ["label:Time zone", "Used where a place has none of its own."],
          ["label:Default sender address", "Who the messages come from."],
          ["heading:Late and stuck work", "After how many days work counts as stuck, and when the person above sees it."],
          ["button:Save workspace defaults", "Messages already in the outbox stay as they are."]] }],
      steps: ["Open a message, and read it as the person who gets it.", "Change the text, and put a test in the outbox.", "Switch off messages you do not need."],
      example: "Write “You can answer until {{due}}” into “Offer ready”, and look at the test.",
      trouble: [["An email is blocked in the outbox.", "Read the reason, correct it, and choose “Try again”."]] },
    { id: "integrations", title: "Integrations & APIs", href: "/settings?view=integrations", intro: "Connect Google, and write down who looks after the other services until their account arrives.",
      shots: [{ id: "integration", path: "/settings?view=integrations", about: "A service and what it needs", before: ["click:button:Configure Gmail"], marks: [
        ["label:Owner", "Who looks after this service."],
        ["label:Account name or ID", "Which account of FoN it will use."],
        ["label:How work goes on without the connection", "What people do when it fails."],
        ["button:Save configuration", "Saves the plan. It does not call the service."]] },
        { id: "google-connect", path: "/settings?view=integrations", about: "The connection with Google", before: ["click:css:#google-steps summary"], marks: [
        ["button:Connect Google", "Takes the key file that Google saved."],
        ["css:#google-steps summary", "Every step for the person who manages Google at FoN."]] }],
      steps: ["For Google: open “How to connect Google”, and give the steps to the person who manages Google at FoN.", "Choose “Connect Google” and the key file. The portal tries it at once.", "Choose “Show a folder”, and decide which event it belongs to and who sees it.", "For every other service: name its owner, and say how the work goes on without it."],
      example: "For ticketing, write who has the account, and that counts are added by hand until it is connected.",
      trouble: [["I filled in everything, and it is still not connected.", "Only Google can be connected here now. For the others this page prepares the connection, and a developer switches it on."], ["Google says that it needs attention.", "Read the sentence under it. Most often somebody deleted the key at Google. Make a new one, and choose “Change the key”. The folders stay."]] },
    { id: "agents", title: "AI & MCP", href: "/settings?view=mcp", intro: "Let Claude, Janus or another AI tool work in the portal for you, with a key of its own, and bring in lists from files.",
      shots: [{ id: "imports", path: "/settings?view=mcp", about: "A list that waits for you", marks: [
        ["heading:Imports to approve", "Every list from a file waits here. Nothing is added before you approve it."],
        ["label:Add Example Tents", "Take the mark away to leave a row out."],
        ["button:Approve 3 rows", "Adds the rows with a mark, all of them or none."]] },
        { id: "agents", path: "/settings?view=mcp", about: "Access for agents", before: ["click:css:.finance-more summary"], marks: [
        ["button:New key", "Makes a key for one agent. It shows once."],
        ["css:.finance-more summary", "What an agent can and cannot do."]] }],
      steps: ["Switch Janus on here for everybody in the team, and set how much it may use in a month.", "For another AI tool choose “New key”, and name the agent. To bring in lists it needs “Read and change”.", "Copy the address and the key into the settings of the AI tool.", "Give the agent a file, and ask it to propose the suppliers, sponsor companies, costs or tasks in it.", "Look at the rows here: what is new, what changes, what is already there, and what has a problem.", "Take the mark away from rows you do not want, and choose “Approve”.", "Stop the key when you no longer need it. The agent is out at once."],
      example: "Give the agent the supplier sheet and say “Propose these to the portal”. Next month, give it the same sheet again: only new and changed rows show up.",
      trouble: [["A row says “Problem”.", "Read the reason beside it. Correct it in the file, and ask the agent to send the list again."], ["The portal refuses the whole list.", "It had an email address, a phone number or a column that the portal does not take. Personal data is not imported yet."], ["The agent says that a person has to do it.", "Decisions, money, publishing, sharing, access and deleting stay with people. Do that step in the portal."], ["The agent cannot connect.", "The key ended or was stopped, or the tool offers only a sign-in window. It needs a place for an “Authorization” header."], ["The agent sees less than I expect.", "It sees what you may see. Chat and files stay closed to it."]] },
    { id: "personal-data", title: "Personal data", href: "/settings?view=personal", intro: "See everything the portal knows about one person, give them a copy, or delete it. Only for administrators.",
      shots: [{ id: "personal-data", path: "/settings?view=personal", about: "Everything about one person", before: ["click:label:Name, email or phone number", "type:alex", "click:button:Search", "click:button:Choose Alex Example", "click:button:Show everything"], marks: [
        ["label:Names", "Add other spellings here, separated by commas. Then choose “Show everything” again."],
        ["css:.import-counts", "What will be deleted, what stays without the details, and what you still have to look at."],
        ["css:.person-table tbody input", "Without a mark, the record stays as it is."],
        ["button:Download a copy", "A package for the person, with their files."],
        ["label:Type DELETE to confirm", "The button works only after this word."]] },
        { id: "periods", path: "/settings?view=personal", about: "How long we keep things", marks: [
        ["heading:How long we keep things", "A period for each kind of data."],
        ["css:.periods details summary", "What is older. Choose “Look up” to see the person."],
        ["heading:What was deleted", "Every deletion, without the name."]] }],
      steps: ["Search for the person, and choose them in the list.", "Add other names, emails and phone numbers that you know.", "Choose “Show everything”. Look at the rows without a mark first: the name may belong to somebody else, or the file may be a signed agreement.", "If the person asked for a copy, choose “Download a copy”. Read it before you send it.", "To delete, choose the reason, type DELETE and press the red button."],
      example: "A candidate who was not hired asks you to delete everything. Their application, CV and sign-in are deleted. A task that named them now says “Deleted person 4”.",
      trouble: [["A payment stays.", "Accounting needs it. Ask your accountant how long, and set that period here."], ["Their first name is still in a message.", "The portal looks for the whole name. Search again with the first name, and mark only the messages that are about this person."], ["Something changed since I looked.", "Somebody saved a record meanwhile. Choose “Look again”."], ["I need it back.", "That is not possible. This is why the portal asks you to type DELETE."]] },
    { id: "knowledge", title: "Company knowledge", href: "/settings?view=knowledge", intro: "Facts that staff, the assistant and visitors may be given. One fact in one place.",
      shots: [{ id: "knowledge", path: "/settings?view=knowledge", about: "Facts and suggestions", marks: [
        ["button:New record", "One fact, with its source and owner."],
        ["button:Release Step-free entrance", "Only released facts are given to others."],
        ["heading:Changes to review", "Suggestions from chat and service."],
        ["label:Question", "Ask as a visitor, and see what they would be told."]] }],
      steps: ["Write the fact in simple English.", "Choose who may see it, and until when it counts.", "Release it.", "Look at it again on its review day."],
      example: "“The entrance is step-free from the river side.” Public, for Lis Be Freaks, until the day after the event.",
      trouble: [["Visitors do not see a fact.", "It has to be released, set to Public, and cleared for public use."]] },
    { id: "change-history", title: "Change history", href: "/settings?view=history", intro: "Who changed a setting, when, and what it was before.",
      shots: [{ id: "change-history", path: "/settings?view=history", about: "The change history", marks: [
        ["heading:Change history", "The newest change is on top. Nobody can edit or delete this list."]] }],
      steps: ["Look here first when something works differently than yesterday.", "Choose one part to make the list shorter."],
      example: "Emails have a new sender. The history says who changed it and when, so you can ask them why.",
      trouble: [["I do not see changes to rights.", "Changes to the rights of people are kept apart from this list."]] },
  ] },
];

export const TOPICS = GROUPS.flatMap((g) => g.topics.map((t) => ({ ...t, group: g })));
export type Found = (typeof TOPICS)[number];
const textOf = (t: Topic) => [t.title, t.intro, ...t.steps, t.example, ...t.trouble.flat(), ...t.shots.flatMap((s) => s.marks.map((m) => m[1]))].join(" ").toLowerCase();
/** Topics that have every word, those with a word in their title first. */
export function findHelp(topics: Found[], query: string): Found[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inTitle = (t: Found) => words.some((w) => t.title.toLowerCase().includes(w));
  return words.length ? topics.filter((t) => { const all = textOf(t); return words.every((w) => all.includes(w)); }).sort((a, b) => Number(inTitle(b)) - Number(inTitle(a))) : topics;
}
/** The topic for the address of a screen: the same view first, then the same page. */
export function topicFor(topics: Found[], path: string, view: string | null): Found | undefined {
  const at = (t: Found) => new URL(t.href, "http://x");
  return (view ? topics.find((t) => at(t).pathname === path && at(t).searchParams.get("view") === view) : undefined) ?? topics.find((t) => t.href === path) ?? topics.find((t) => t.shots.some((s) => s.path.split("?")[0] === path));
}
