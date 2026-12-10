Audit the entire Kove repository against its README.md.

Verify that every documented feature actually exists and works.

Specifically:
1. Compare package.json dependencies with the actual imports and integrations.
2. Verify Socket.io and Nodemailer dependencies.
3. Verify all documented MongoDB models exist.
4. Verify all listed routes and controllers.
5. Verify the host calendar, messaging, notifications and admin dashboard.
6. Verify multi-currency conversion and MapTiler proxy configuration.
7. Verify the seed script creates the documented demo accounts.
8. Run npm install and npm test.
9. Correct missing dependencies, scripts or inaccurate README claims.
10. Ensure .env.example contains every required environment variable without actual credentials.

Do not remove features to make the README appear accurate. Fix the implementation where necessary and update documentation to reflect verified functionality.

Provide a final audit report with PASS, FAIL and NOT IMPLEMENTED statuses.
