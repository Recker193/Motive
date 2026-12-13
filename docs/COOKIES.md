# Cookie Policy

**App:** Motive · **Team:** Darpajuice · **Last updated:** 13 December 2026

## What this policy covers

Motive **does not set any cookies**: no cookie is written by the web app or by the server. It uses your browser's **Web Storage** (`localStorage` and `sessionStorage`), which works like a cookie in one respect: it keeps small pieces of data on your device. The same rules on consent apply, so we list everything here.

Everything below is stored only on your device. Nothing in this list is sent to advertisers or analytics services, and we use no analytics or advertising tools at all. The login token is sent to our backend with your requests so it can recognise you; the other values are read by the app in your browser only.

Controller: team **Darpajuice**, **prsro@outlook.com**. For the rest of your personal data, see the [Privacy Policy](PRIVACY.md). For the rules of using the app, see the [Terms and Conditions](TERMS.md).

## What is stored in your browser

| Name | Where | Category | Purpose | Duration |
|---|---|---|---|---|
| `motive:auth-token:v1` | sessionStorage | Strictly necessary | keeps you signed in | until you close the tab or sign out |
| `motive:lang:v1` | localStorage | Preference | remembers the chosen language | until you clear site data |
| `motive:preferences:v1` | localStorage | Preference | remembers the theme and editor preferences | until you clear site data |
| `motive:projects:v1` | localStorage | Strictly necessary | keeps the projects you have open | until you clear site data |
| `motive:workspace:v1` | localStorage | Strictly necessary | keeps the workspace state | until you clear site data |
| `motive.collab.*` | localStorage | Strictly necessary | remembers the shared project you have open | until you clear site data |
| `motive.aiKey` | localStorage | Strictly necessary (only if you enter a key) | your AI model key; sent with your AI requests, never stored by the server | until you remove it or clear site data |
| `motive.providers` | localStorage | Strictly necessary (only if you enter them) | the provider addresses and keys you entered | until you clear site data |
| `motive.socials` | localStorage | Strictly necessary (only if you link accounts) | the Mastodon or Bluesky token or app password you provided, used only when you post | until you unlink or clear site data |
| `motive.blenderToken` | localStorage | Strictly necessary (only if you use Blender) | the local token for the Blender bridge | until you remove it or clear site data |
| `motive.repoPath` | localStorage | Preference | remembers the local project path | until you clear site data |

Keys and tokens are stored unencrypted in your browser, as with any web app. Do not enter them on a shared computer, and clear site data when you are done.

## Consent and how to manage it

Because we store only what the app needs to work (what you asked for by signing in, choosing a language or entering a key) and nothing for analytics or advertising, the app shows **no consent banner**. If we ever add analytics or advertising storage, we will ask for consent first and list it in the table above.

You can delete everything yourself at any time:

- **In the app:** sign out (removes the login token). Settings has a reset that removes the projects kept in this browser, and **Delete account** removes your server data and clears all of the above.
- **In your browser:** delete site data for this site.
  - **Chrome:** Settings → Privacy and security → Cookies and other site data
  - **Firefox:** Settings → Privacy & Security → Cookies and Site Data
  - **Edge:** Settings → Cookies and site permissions
  - **Safari:** Settings → Privacy → Manage Website Data

If you block this storage you will not be able to sign in and some features will not work. Clearing site data also deletes projects kept only in the browser, so export anything you want to keep.

## Changes and contact

When we add or remove stored items, we update the list and the date at the top. If a new category requires consent, we ask for it first.

For questions about cookies:

- **Team:** Darpajuice
- **Email:** prsro@outlook.com

You can lodge a complaint with the ANSPDCP, www.dataprotection.ro.
