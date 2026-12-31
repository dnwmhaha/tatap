---
name: taTap
description: Tap who. Tap what. Sent.
colors:
  shell: "#252F3D"
  shell-deep: "#1F2432"
  coral: "#FF5252"
  coral-text: "#C62F2F"
  sent: "#03AB49"
  background: "#F4F4F4"
  surface: "#FFFFFF"
  pressed: "#E4E6E9"
  line: "#D5D8DC"
  outline: "#78818D"
  text: "#1F2432"
  muted: "#5A6370"
  danger: "#B3261E"
typography:
  title:
    fontFamily: "Roboto"
    fontSize: "28px"
    fontWeight: 300
    lineHeight: "35px"
  name:
    fontFamily: "Roboto"
    fontSize: "22px"
    fontWeight: 300
    lineHeight: "28px"
  label:
    fontFamily: "Roboto"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: "24px"
  body:
    fontFamily: "Roboto"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "23px"
  muted:
    fontFamily: "Roboto"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  tile:
    fontFamily: "Roboto Condensed"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "19px"
rounded:
  dialog: "10px"
  bubble: "12px"
  pill: "24px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "36px"
components:
  button-primary:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "10px 22px"
  button-brand:
    backgroundColor: "{colors.coral}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "10px 22px"
---

# taTap design

## Overview

The look comes from the original taTap design: a navy shell, one coral accent, light Roboto names, and messages that
open in place under a person. The tokens live in `src/ui/theme.ts`, and that file wins if the two disagree. The colours
above are for light mode. Dark mode has its own value for each.

The signature is the second tap. The tile you tapped turns into a green check, then the messages fold away.

## Colors

- **Shell** (navy) is the tab bar and the headers in both modes, and the whole page before there is anything to list.
- **Coral** is the logo and anything waiting for you. White on it is only 3.2:1, so words on coral are navy, and coral
  words on a light page use `coral-text`.
- **Sent** (green) means one thing: taTap's server has the message. Handing over to another app never uses it.
- **Person colours** are in `src/core/colors.ts`. An open row fills with the person's colour, so a wrong pick is obvious
  before the second tap. Their names are part of the saved data, so change the values but never the names.

## Typography

Roboto Light for names and titles, Regular for reading, Medium for controls. Roboto Condensed Bold is for message tiles
only. The fonts are bundled, because the desktop app's content security policy blocks remote ones.

## Layout

- Four tabs along the bottom, in reach of a thumb. The original design had them on top. Content is 720 px wide at most.
- People are full-width rows. Messages are tiles in two to six columns, depending on width.
- A message over 40 characters gets a row of its own. Messages are never cut short, because the tap sends them.

## Elevation & Depth

Flat. Hairlines separate things, and colour shows what is open.

## Shapes

Circles for people, pills for buttons, square tiles for messages. An inbox bubble has one square corner, which points at
the sender.

## Components

- `PersonRow` and `MessageStrip`: the pad. `TabBar`: navigation. `Hero`: the navy page with the logo.
- `Rows` and `Row`: every other list. `Field`: an underlined input with its label above and its error below.
- `Icon`: Material Icons as SVG. Emoji only appear inside messages.

## Do's and Don'ts

- Do keep targets at least 48 px, text at 4.5:1, and control edges at 3:1.
- Do say what happened next to where it was tapped.
- Don't say "Sent" for SMS, WhatsApp or email. taTap cannot see whether the user pressed send there.
- Don't add cards, shadows or a second accent colour.
