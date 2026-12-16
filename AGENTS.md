<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes (APIs, conventions, and file structure may all differ from your training data). Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:style-rules -->
# Writing style

Never use an em dash (the "—" character) anywhere: not in user-facing copy, not in code comments, not in commit messages, not in docs. Use a comma, colon, period, parentheses, or a plain hyphen ("-"), whichever reads best. This is a hard rule for every string the product renders and for all source comments.
<!-- END:style-rules -->

<!-- BEGIN:deploy-rules -->
# Deploying

Push to main as usual: staging deploys at once. Production is deployed by the server itself, every night at 10 PM New York time, with what staging runs (`deploy/portal/nightly-deploy.sh`, owner, 16 December 2026). Do not deploy production by hand: only something urgent, and tell the owner when you do. Database migrations still go to both databases when the change ships.
<!-- END:deploy-rules -->
