# Log of the next run

## Alan's permissions (26 December 2026, 1:30)

His words: "Yes, you can go commit everything, release the changes tomorrow morning, and also stop gracefully the other scheduled tasks
that are running tonight." To "may I erase the numbers of logged-out learners from your course's list?": "Yes." On the Breton chapters: "No, in Breton".

What the run may do:
- Build groups 1, 2 and 3, in this order, and take the proposed defaults of the plan.
- Commit and push to master, after the checks of each commit.
- One release tag on 26 December between 8:00 and 12:00, once the gate has passed, with the groups that are finished.
- Erase the documents of `courseLearnerNumbers`, and nothing else, as part of that release.

Not covered: groups 4 and 5; publishing a keyboard or any record; removing the built-in keyboards (section 10) before Alan has published
Breton's; server files; any other deletion.

## Progress

- 26 December, 3:56: started. 5-hour window at 0 %, week at 53 %. The keep-awake tool is not in this session.
- **The preview servers need Alan's approval** (`stand-in-pds` and `web` were both refused, nobody to ask). Nothing can be seen in a browser,
  so **no tag and no release this run**: commits stay on master. Checked instead: types, lint, the tests that render the pages, the database suites.
- Section 3 (leaderboards): built.
