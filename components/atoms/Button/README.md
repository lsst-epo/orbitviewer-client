# Button

The text button. Pass an `href` and it is a locale-aware link; otherwise it is
a `<button type="button">`.

`primary` is the legacy's primary button: a turquoise-600 fill with a
turquoise-100 label. `pill` is the header's share trigger and has a size of its
own.

## Hover

Filled variants darken one step and keep the resting color as their border. The
label does not change, so its contrast only goes up.

## Why not epo-react-lib's Button

It sets `color` with `!important`, and its link form is typed for plain
`next/link`, which knows nothing of our locales.

## Overriding

`className` is for placement. To override something set here, use a selector
with more than one class, since stylesheet order is not guaranteed.
