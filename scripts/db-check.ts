import { neon } from '@neondatabase/serverless';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL belum diatur. Salin .env.example menjadi .env dan isi connection string Neon.');
  process.exit(1);
}

const sql = neon(connectionString);
try {
  const rows = await sql`SELECT NOW() AS server_time, current_database() AS database_name`;
  console.log('Neon connection OK:', rows[0]);
} catch (error) {
  console.error('Neon connection failed:', error);
  process.exit(1);
}
