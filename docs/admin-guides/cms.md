# Content

![The editor](../../assets/screenshots/admin/15-cms-editor.jpg)

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> InReview: Send for review
  InReview --> Draft: Back to draft
  InReview --> Approved: Approve
  Approved --> Scheduled: Schedule
  Approved --> Published: Publish now
  Scheduled --> Published: At the chosen time
  Published --> Archived: Take offline
```

Editors write and send for review. Administrators approve and publish.

- Write in Markdown. HTML is shown as text and never runs.
- Every save is a new version. Editing a live article does not change what visitors see until the new version is published.
- **Versions** restores an old version as a new draft.
- The address cannot change after publishing, so links keep working.
- Images are converted to WebP, limited to 1,600 pixels wide, and need a description for people who cannot see them.

The seed adds five researched articles with sources. They wait in review: read them before you publish.
