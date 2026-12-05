
import 'dotenv/config';
import pool from './db.js';

async function verifySchema() {
    try {
        console.log('Checking CreatorHub database connection...');

        const connection = await pool.query('SELECT NOW()');

        console.log('Database connection successful.');
        console.log('Database time:', connection.rows[0].now);

        // Verify database tables
        const tables = await pool.query(`
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
                AND table_type = 'BASE TABLE'
            ORDER BY table_name;
        `);

        console.log('\nCreatorHub Database Tables:');
        console.table(tables.rows);
        console.log(`Total tables found: ${tables.rowCount}`);

        // Verify foreign-key relationships
        const foreignKeys = await pool.query(`
            SELECT
                tc.table_name,
                kcu.column_name,
                ccu.table_name AS referenced_table,
                ccu.column_name AS referenced_column,
                rc.delete_rule
            FROM information_schema.table_constraints AS tc
            JOIN information_schema.key_column_usage AS kcu
                ON tc.constraint_name = kcu.constraint_name
                AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage AS ccu
                ON ccu.constraint_name = tc.constraint_name
                AND ccu.table_schema = tc.table_schema
            JOIN information_schema.referential_constraints AS rc
                ON tc.constraint_name = rc.constraint_name
                AND tc.constraint_schema = rc.constraint_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
                AND tc.table_schema = 'public'
            ORDER BY tc.table_name, kcu.column_name;
        `);

        console.log('\nCreatorHub Foreign Key Relationships:');
        console.table(foreignKeys.rows);
        console.log(`Total foreign keys found: ${foreignKeys.rowCount}`);

    } catch (error) {
        console.error('\nDatabase verification failed.');
        console.error('Error name:', error.name);
        console.error('Error message:', error.message);
        console.error('Error code:', error.code);
        console.error('Error detail:', error.detail);
        console.error('Full error:', error);

    } finally {
        await pool.end();
    }
}

verifySchema();