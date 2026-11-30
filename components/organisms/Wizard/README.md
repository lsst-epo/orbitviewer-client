# Wizard

The first-run walkthrough: spotlights each part of the interface in turn.
Ported from the legacy Eleventy app. All five of the legacy's steps are here,
in its order.

Steps target elements by a `data-wizard-step` attribute, as the legacy did, so
the chrome stays unaware of the wizard.

## The cut-out is four panels, not one masked overlay

The legacy darkens the screen with one masked overlay. A mask hides pixels but
not hit-testing, so it **still swallows pointer events over the very element it
is meant to be revealing**.

Four shades around the hole leave it genuinely open. The overlay itself catches
nothing; the shades do the blocking.

## The card is placed from the measured spotlight

Each step names a placement, and the spotlight's edges reach the stylesheet as
custom properties. The legacy used literal offsets per step, which only hold for
its exact layout. At 768px and below, the card is centred above every target but
the navigation, which it sits below.

Elements sharing a `data-wizard-step` value are spotlit together, which is how
the first step covers three toolbar items and not Tours.

## It re-measures when anything moves

A `ResizeObserver` on the targets and card misses a target that moves without
resizing, so window resizes and finished transitions also trigger a measurement.

## Steps fade, and the fade ends before the swap

The cut-out is covered while the spotlight moves. The swap waits for the card's
`transitionend`: the scene can delay a transition's start, so a timer alone
moves the card while it is still visible. The timer is only a fallback.

## Dismissal

`wizardSkipped` in `localStorage`. A write failure is non-fatal — the
walkthrough will simply be offered again next time, which is better than
failing the first visit over a storage quota.

## Styling notes

The primary action is the legacy's primary button:
a turquoise-600 fill with a turquoise-100 label — the same inversion the splash
and tour-player buttons had.
