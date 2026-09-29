import { test as teardown } from "@playwright/test";
import fs from "node:fs";
import {
  AUTH_DIR,
  createAdminClient,
  deleteTestUser,
  loadUsers,
  sweepOrphanTestUsers,
} from "../helpers/admin";

/**
 * Apagar o usuário limpa tudo em cascata: profiles.id referencia auth.users
 * ON DELETE CASCADE, e vehicles/refuels/upgrade_interests/maintenances
 * cascateiam de profiles(id).
 *
 * Roda como projeto de teardown do Playwright (não globalTeardown) para
 * executar mesmo quando um spec falha.
 */
teardown("apaga os usuários de teste", async () => {
  const admin = createAdminClient();
  const users = loadUsers();

  const falhas: string[] = [];
  for (const user of Object.values(users)) {
    try {
      await deleteTestUser(admin, user.id);
    } catch (error) {
      falhas.push(`${user.role} (${user.email}): ${(error as Error).message}`);
    }
  }

  fs.rmSync(AUTH_DIR, { recursive: true, force: true });

  // Varre sobras de execuções que morreram no meio, para elas não se
  // acumularem no projeto de dev.
  const orfaos = await sweepOrphanTestUsers(admin);
  if (orfaos.length > 0) {
    console.log(
      `Varridos ${orfaos.length} usuários de teste órfãos de execuções anteriores.`
    );
  }

  if (falhas.length > 0) {
    throw new Error(
      `Usuários de teste não foram apagados e vão sujar o próximo run:\n${falhas.join("\n")}`
    );
  }
});
