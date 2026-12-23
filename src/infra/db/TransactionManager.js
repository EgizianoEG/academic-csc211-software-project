/** Runs repository operations on a shared PostgreSQL client inside one transaction, committing or rolling back as a unit. */

export class TransactionManager {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * Execute callback inside an atomic PostgreSQL transaction.
   * @template T
   * @param {(tx: import('pg').PoolClient) => Promise<T>} callback
   * @returns {Promise<T>}
   */
  async withTransaction(callback) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure on broken socket
      }
      throw err;
    } finally {
      client.release();
    }
  }
}

export default TransactionManager;
