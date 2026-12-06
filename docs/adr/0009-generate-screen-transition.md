---
status: accepted
date: 2026-12-06
---

# The generate screen's state is one pure transition

`components/generate/generate-screen.ts` holds the generate screen's state and rules. `transition(state, event)` takes the current state and one event (a photo chosen, Generate pressed, an answer arrived, the Balance read again) and returns the next state plus a list of side effects to run: `request-design`, `show-photo`, `read-balance`. It never calls the network or React. `generate-content.tsx` sends events, runs the effects, and draws the state. `screenMessages` turns the state, the viewer and the Balance into the messages under Generate, each in its own fixed slot (the slot is the React key, since two messages can share a title).

## Why

The state was spread over a global Zustand store left from the polling era (`stores/generation-store.ts`: a job status the synchronous route never sends), `useState` calls in the component, and a ref that copied the choices for the Sign in again link. The rules (when Generate is allowed, re-reading the Balance after a 402, spending the Guest design, a fresh Turnstile check after a miss) lived in event handlers, so the only way to test them was to render the whole screen: an 866-line component test. The global store also kept the last result across client navigation.

## Decisions inside this one

- **Effects are data.** `transition` returns `{ state, effects }`. The component's `run(effect, send)` does the work and sends the result back as an event (`answered`, `balance-read`). So "re-read the Balance after every member answer", "after a 402, wait for the Balance before saying anything" and "a Guest design never re-reads the Balance" are module tests with no React and no fetch.
- **One guard.** `canGenerate` decides whether Generate does anything, both for the button and inside `transition`. The component does not check it again.
- **The Balance is an argument, not state.** It stays in `stores/user-store.ts`, shared with the header and the checkout notice. `generate-pressed` and `balance-read` carry it, read from the store when the event is sent; `screenMessages` takes the one on screen. `null` means not loaded (no User yet).
- **The viewer (Guest or member) is an argument, not state.** The screen stays mounted when a Guest signs up or signs in from the header, so the design they just made stays on screen. `canGenerate`, `screenMessages` and `generate-pressed` take the viewer at the moment they run; a run remembers the viewer it started with, so its answer follows the rules it was sent under. Kept as state, it froze at mount: a Guest who signed in after the free design stayed locked out until a reload.
- **Time is an argument.** `generate-pressed` and `answered` carry `at`, and `messageFor` takes `now`, so the "try again in about N minutes" text is fixed at the answer and tests need no fake timers.
- **The screen is local.** A new visit starts from `initialScreen`, so an old result no longer comes back after client navigation.
- **The Sign up action inside a stored "Free design used" or "Guest designs paused" message uses the choices on screen**, not the ones at Generate time. Choices are locked while a design is made, so they differ only if changed after the answer, and then the new ones are the ones to keep. Sign in again already used the choices on screen.
- **Removed with it:** `stores/generation-store.ts`, the job-era `IGenerationResult`, `IDesignOptions` and `IGenerateRequest`, and the user store's `setUser`, `setCredits`, `setIsLoading`, `setError`, `deductCredit`, `addCredits` and `reset`, none of which production code called.

## Considered options

- **A reducer through `useReducer`, returning only state** (the default, built as a prototype): rejected. It rendered the same markup in all 52 compared states and kept the component 34 lines shorter, but the async order (request, then show the photo, then a member's Balance re-read, then the 402 message) stayed in `handleGenerate`, and `canGenerate` had to be checked there too. Those rules could only be tested by rendering the screen, which is what this change set out to stop.
- **Transition plus effects through a small `useGenerateScreen` hook** (chosen): the whole flow is testable as data. The cost is a 17-line hook that keeps the latest state in a ref so a chain of events in one tick reads the newest state.
- **Keep a Zustand store, cleaned up:** rejected. It is global, so a result leaks across navigation, and it still leaves the effects in the component.

## Reopening

- **The screen needs to survive navigation** (for example coming back from the pricing page with the photo still there): keep the state outside React then, but keep `transition` as the only writer.
- **A new step joins the flow** (a second request, a retry): add an event and an effect to the module first, with a module test; the component only runs it.
- **React gives `useReducer` a way to return effects:** move the hook onto it and drop the ref.
