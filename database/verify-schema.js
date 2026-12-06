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

        // Verify foreign-key relationships using PostgreSQL system catalogs.
        // This correctly matches individual columns in composite foreign keys.
        const foreignKeys = await pool.query(`
            SELECT
                con.conname AS constraint_name,
                source_table.relname AS table_name,
                source_column.attname AS column_name,
                referenced_table.relname AS referenced_table,
                referenced_column.attname AS referenced_column,
                source_keys.ordinality,
                CASE con.confdeltype
                    WHEN 'a' THEN 'NO ACTION'
                    WHEN 'r' THEN 'RESTRICT'
                    WHEN 'c' THEN 'CASCADE'
                    WHEN 'n' THEN 'SET NULL'
                    WHEN 'd' THEN 'SET DEFAULT'
                    ELSE 'UNKNOWN'
                END AS delete_rule
            FROM pg_constraint AS con

            JOIN pg_class AS source_table
                ON source_table.oid = con.conrelid

            JOIN pg_namespace AS source_schema
                ON source_schema.oid = source_table.relnamespace

            JOIN pg_class AS referenced_table
                ON referenced_table.oid = con.confrelid

            CROSS JOIN LATERAL
                unnest(con.conkey) WITH ORDINALITY
                AS source_keys(attnum, ordinality)

            JOIN LATERAL
                unnest(con.confkey) WITH ORDINALITY
                AS referenced_keys(attnum, ordinality)
                ON referenced_keys.ordinality = source_keys.ordinality

            JOIN pg_attribute AS source_column
                ON source_column.attrelid = source_table.oid
                AND source_column.attnum = source_keys.attnum

            JOIN pg_attribute AS referenced_column
                ON referenced_column.attrelid = referenced_table.oid
                AND referenced_column.attnum = referenced_keys.attnum

            WHERE con.contype = 'f'
                AND source_schema.nspname = 'public'

            ORDER BY
                source_table.relname,
                con.conname,
                source_keys.ordinality;
        `);

        console.log('\nCreatorHub Foreign Key Relationships:');
        console.table(foreignKeys.rows);
        console.log(
            `Total foreign-key columns found: ${foreignKeys.rowCount}`
        );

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