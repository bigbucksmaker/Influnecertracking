# Staging checks

Keep this branch separate from production. Target staging with reviewed changes. Before loading private fixtures, confirm that the preview database is isolated, the application requires sign-in and the redirect returns to the staging host. Check that the latest deployment retains existing revisions. Never commit fixture data or connection details.
