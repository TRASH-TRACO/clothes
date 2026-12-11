/**
 * 밤마다 도는 백업의 몸통.
 *
 * 아침 알림 라우트가 알림을 보낸 뒤에 이걸 이어서 돈다 (cron 칸이 두 개뿐이라
 * 아침 한 번에 둘을 묶었다). 따로 부를 길도 남겨 뒀다 — app/api/backup/daily.
 */
import { buildBackup } from "./backup-build";
import { BACKUP_BUCKET, backupPath, prune } from "./backup-store";
import { seoulToday } from "./calendar";
import type { createAdminClient } from "./supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export type BackupRun = {
  stamp: string;
  saved: number;
  failed: number;
};

export async function runBackup(supabase: Admin): Promise<BackupRun> {
  const stamp = seoulToday();

  // 백업할 게 있는 사람만 돈다. 가입만 하고 안 쓰는 사람까지 매일 묶을 이유가 없다.
  const { data, error } = await supabase.from("items").select("user_id");
  if (error) throw new Error(error.message);

  const users = [...new Set((data ?? []).map((row) => String(row.user_id)))];
  let saved = 0;
  let failed = 0;

  for (const userId of users) {
    try {
      const { file } = await buildBackup(supabase, userId);
      const { error: upload } = await supabase.storage
        .from(BACKUP_BUCKET)
        .upload(backupPath(userId, stamp), file, {
          contentType: "application/zip",
          // 같은 날 두 번 돌면 덮어쓴다. 날짜별로 하나면 된다.
          upsert: true,
        });
      if (upload) throw new Error(upload.message);
      saved += 1;
      await prune(supabase, userId);
    } catch (cause) {
      // 한 사람이 실패해도 나머지는 묶는다
      failed += 1;
      console.error("[backup]", userId, cause instanceof Error ? cause.message : cause);
    }
  }

  return { stamp, saved, failed };
}
