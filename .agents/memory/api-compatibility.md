---
name: API compatibility contract
description: Preserve installed TestFlight and web clients during API security changes.
---

API security hardening must stay backward compatible with the iOS TestFlight
build already installed on testers' phones and the web app. Silently drop fields
the user is not allowed to change rather than rejecting the whole request.

**Why:** The user explicitly made compatibility a hard requirement; installed
native clients cannot be updated along with an unpublished server change.

**How to apply:** Preserve legitimate request/response contracts when restricting
editable fields. Test legacy full-row payloads and existing browser upload formats,
not only new minimal clients. Clearly disclose any intentional media restriction
or compatibility exception for review before publishing.

Life Timeline deliberately supports approximate `YYYY` and `YYYY-MM` dates as
well as complete dates, and its attachment picker offers “Photo or Document.”

**Why:** The user identified these existing app promises when correcting
overly broad date and image-only security rules.

**How to apply:** Preserve timeline-specific partial-date and document support;
do not impose full-date-only or photo-only policies intended for other routes.
