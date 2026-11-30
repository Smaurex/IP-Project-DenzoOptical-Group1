## Google sign-in

1. Create a Google OAuth Web client and add the authorized JavaScript origin `http://localhost:3000`.
2. Run `includes/google_auth_migration.sql` against the database.
3. Install the dependency with `npm install google-auth-library@10`.
4. Set `GOOGLE_CLIENT_ID` in `.env` to the Web client ID.