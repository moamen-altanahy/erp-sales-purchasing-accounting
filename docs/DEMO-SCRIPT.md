# Demo video: shot list

Eight scenes, about four seconds each, from the live deployment. The first scene is the live URL
itself, because the point of the video is that a stranger can open it.

1. The live app on its real URL, address bar visible.
2. Sign in as the company manager, then the dashboard with the month's figures.
3. An invoice being posted: stock changes and the journal entry appears in the same action.
4. The trial balance: debits equal credits on screen.
5. The permission boundary: the sales rep opening the users page and being refused.
6. The rate limit: the login form answering 429 after repeated attempts.
7. The status page: test count, coverage, the CI run link, the health dot and the measured response time.
8. The API documentation page, then the end card with the repository URL.

Capture each scene as a PNG into one folder with `captions.txt` beside it, one line per image, then:

    scripts/make-demo-video.sh shots/ erp-demo.mp4
