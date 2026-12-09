import os from 'node:os';
import path from 'node:path';

// Pengujian tidak boleh menyentuh data/devhub.db milik aplikasi. Setiap proses
// tes mendapat file database sementara sendiri sebelum src/lib/db diimpor.
if (!process.env.DEVHUB_DB_PATH) {
  process.env.DEVHUB_DB_PATH = path.join(
    os.tmpdir(),
    `devhub-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.db`,
  );
}
