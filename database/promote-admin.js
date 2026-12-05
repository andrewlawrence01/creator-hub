import pool from './db.js';

async function promoteAdmin() {
    const email = 'andrewclawrence01@gmail.com';

    try {
        console.log(`Promoting ${email} to administrator...`);

        const result = await pool.query(
            `UPDATE users
             SET global_role = 'admin'
             WHERE LOWER(email) = LOWER($1)
             RETURNING user_id, email, global_role`,
            [email]
        );

        if (result.rowCount === 0) {
            console.log('No matching account was found.');
            return;
        }

        console.log('\nAdministrator account updated successfully:');
        console.table(result.rows);

    } catch (error) {
        console.error('Promotion failed:', error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

promoteAdmin();