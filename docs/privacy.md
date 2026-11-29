# Privacy at Juggle

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

Juggle is a student project and its privacy features are still being checked. Use the demo and sample data for evaluation. Avoid uploading real student documents or other people's information to the demo.

## What the app handles

A plan can include courses, deadlines, schedules, work shifts, goals and applications. When signed in and configured, Juggle saves the plan to Supabase. The sign-in provider keeps account information, and some account-scoped data can be kept in your browser. The app can record usage events for signed-in users. The demo is designed not to save your plan to an account or browser storage.

## AI and other services

When an AI import is used, its input is sent to the server and then to Gemini for processing. A syllabus may contain a PDF or pasted text; roster imports can contain an image, and posting imports can include text or a link. A roster image may include other people's information even though the extractor is asked to return only your row. Review and correct extracted information before saving. The team's policy is to use only demo data with the free Gemini key; enforcement and external provider retention must be confirmed before accepting real data.

The project also includes integrations for email and test payments. Availability depends on configuration. Never submit real payment details in a test checkout.

## Export and delete

Settings offers an export of your current plan and eligible data stored on this device. Delete my data removes the saved plan and account-scoped local app data on the current device after confirmation. **It does not delete your sign-in, usage records, email history, subscription record or groups.** A complete deletion process has not been confirmed. Copies previously exported to your device are not deleted by this action.

## Open privacy items

The team intends to limit collection, obtain appropriate consent, support access and deletion, and avoid selling data or using advertising. The exact operational policies, contact details, data retention and third-party handling still need confirmation. Career-centre sharing and minimum group size also require verification before they can be described as available. Contact the project team through the course until a dedicated privacy contact is established.
