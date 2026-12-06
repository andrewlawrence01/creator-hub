import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,

    ssl: {
        rejectUnauthorized: false
    },

    connectionTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    max: 5
});

pool.on('connect', () => {
    console.log('CreatorHub database connection established.');
});

pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL error:', error.message);
});

export default pool;