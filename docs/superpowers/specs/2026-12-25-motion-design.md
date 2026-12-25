# Movement and polish

One layer for the portal and the public website: `src/app/motion.css`, loaded last.

## Decisions

- **Movement never carries meaning.** Every screen says the same with movement switched off. All of it sits inside `prefers-reduced-motion: no-preference`, and none of it prints.
- **Short and one curve.** 0.14 s for an answer to a press, 0.22 s for something that opens, at most 0.5 s for the first view of a hero. One easing curve (`--ease`).
- **Only cheap properties move**: opacity, translate, scale, colour and shadow. Nothing changes the layout while it moves, so nothing jumps under a finger.
- **What moves**: things you press (hover, press), a new screen (its parts rise one after another), dialogs, the assistant, the chat and the cookie notice (open from where they belong), unfolding details, new messages, errors and confirmations, the active mark of the side menu, the shadow of the top bar once the page scrolls.
- **A saved form says "Saved"** in a small confirmation that leaves by itself (`src/components/toast.tsx`). It is read out politely and never holds something a person must act on. Problems stay in the form, next to the button.
- **Polish without movement**: fields show hover and focus on their border, headings wrap evenly, the page does not shift sideways when a scrollbar appears, empty lists have a dashed frame.

## Later

Movement between two screens (view transitions) once the router supports it without a flag, and closing movement for dialogs.
