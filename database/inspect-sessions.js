import 'dotenv/config';
import pool from './db.js';

async function inspectSessions() {
    try {
        console.log('Inspecting CreatorHub session storage...');

        // Inspect session table structure
        const columns = await pool.query(`
            SELECT
                column_name,
                data_type,
                udt_name,
                is_nullable
            FROM information_schema.columns
            WHERE table_schema = 'public'
                AND table_name = 'user_sessions'
            ORDER BY ordinal_position;
        `);

        console.log('\nSession Table Structure:');
        console.table(columns.rows);

        // Count sessions and identify which contain user IDs.
        const sessionCounts = await pool.query(`
            SELECT
                COUNT(*) AS total_sessions,
                COUNT(*) FILTER (
                    WHERE sess::jsonb ? 'user'
                ) AS authenticated_sessions,
                COUNT(*) FILTER (
                    WHERE sess::jsonb -> 'user' ? 'user_id'
                ) AS sessions_with_user_id,
                COUNT(*) FILTER (
                    WHERE sess::jsonb -> 'user' ? 'email'
                ) AS sessions_with_email,
                COUNT(*) FILTER (
                    WHERE expire > CURRENT_TIMESTAMP
                ) AS unexpired_sessions
            FROM user_sessions;
        `);

        console.log('\nSession Counts:');
        console.table(sessionCounts.rows);

        // Show which user fields exist across all sessions.
        const userFields = await pool.query(`
            SELECT
                fields.key AS user_session_field,
                COUNT(*) AS sessions_containing_field
            FROM user_sessions
            CROSS JOIN LATERAL
                jsonb_object_keys(
                    COALESCE(sess::jsonb -> 'user', '{}'::jsonb)
                ) AS fields(key)
            GROUP BY fields.key
            ORDER BY fields.key;
        `);

        console.log('\nUser Session Fields:');
        console.table(userFields.rows);

        console.log('\nSession inspection completed.');

    } catch (error) {
        console.error('\nSession inspection failed.');
        console.error('Error:', error.message);
        console.error('Error code:', error.code);

    } finally {
        await pool.end();
    }
}

inspectSessions();