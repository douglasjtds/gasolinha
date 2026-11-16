import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  computeRemindersForMaintenance,
  findSupersedingMaintenance,
  getPendingAlerts,
  isMaintenanceType,
  isReminderSuperseded,
  isReminderable,
  listReminders,
  normalizeMaintenance,
  parseDecimal,
  replaceReminder,
  sanitizeDecimal,
  upsertCachedMaintenance,
  type Maintenance,
  type MaintenanceReminders,
} from "@/lib/maintenance";

const HOJE = "2026-03-01";
const ODOMETRO_ATUAL = 10_000;

function manutencao(
  reminders: MaintenanceReminders | null,
  overrides: Partial<Maintenance> = {}
): Maintenance {
  return {
    id: "m1",
    vehicle_id: "v1",
    types: ["oil_change"],
    date: "2026-01-15",
    odometer: 9_000,
    total_cost: 300,
    shop: null,
    notes: null,
    reminders,
    created_at: "2026-01-15T12:00:00Z",
    attachments: [],
    ...overrides,
  };
}

/** Status do único alerta esperado, para os casos de um lembrete só. */
function statusDe(reminders: MaintenanceReminders, odometro = ODOMETRO_ATUAL) {
  const alertas = computeRemindersForMaintenance(
    manutencao(reminders),
    odometro,
    HOJE
  );
  assert.equal(alertas.length, 1, "esperava exatamente um alerta");
  return alertas[0];
}

describe("computeRemindersForMaintenance — limiar de quilometragem", () => {
  // O corte é kmRemaining <= 500 para "upcoming" e <= 0 para "overdue".
  test("501 km restantes ainda não alerta", () => {
    const alerta = statusDe({ oil_change: { odometer: 10_501, date: null } });
    assert.equal(alerta.status, "none");
    assert.equal(alerta.kmRemaining, 501);
  });

  test("exatamente 500 km restantes já alerta", () => {
    const alerta = statusDe({ oil_change: { odometer: 10_500, date: null } });
    assert.equal(alerta.status, "upcoming");
    assert.equal(alerta.kmRemaining, 500);
  });

  test("zero km restantes conta como vencido", () => {
    const alerta = statusDe({ oil_change: { odometer: 10_000, date: null } });
    assert.equal(alerta.status, "overdue");
    assert.equal(alerta.kmRemaining, 0);
  });

  test("odômetro já passado é vencido", () => {
    const alerta = statusDe({ oil_change: { odometer: 9_000, date: null } });
    assert.equal(alerta.status, "overdue");
    assert.equal(alerta.kmRemaining, -1_000);
  });
});

describe("computeRemindersForMaintenance — limiar de data", () => {
  // O corte é daysRemaining <= 30 para "upcoming", mas < 0 para "overdue":
  // o dia do vencimento ainda conta como "chegando", não como vencido.
  test("31 dias à frente ainda não alerta", () => {
    const alerta = statusDe({ oil_change: { odometer: null, date: "2026-04-01" } });
    assert.equal(alerta.status, "none");
    assert.equal(alerta.daysRemaining, 31);
  });

  test("exatamente 30 dias à frente já alerta", () => {
    const alerta = statusDe({ oil_change: { odometer: null, date: "2026-03-31" } });
    assert.equal(alerta.status, "upcoming");
    assert.equal(alerta.daysRemaining, 30);
  });

  test("vencendo hoje ainda é 'chegando', não vencido", () => {
    const alerta = statusDe({ oil_change: { odometer: null, date: HOJE } });
    assert.equal(alerta.status, "upcoming");
    assert.equal(alerta.daysRemaining, 0);
  });

  test("um dia de atraso já é vencido", () => {
    const alerta = statusDe({ oil_change: { odometer: null, date: "2026-02-28" } });
    assert.equal(alerta.status, "overdue");
    assert.equal(alerta.daysRemaining, -1);
  });
});

describe("computeRemindersForMaintenance — combinações", () => {
  test("lembrete sem km e sem data não gera alerta", () => {
    const alerta = statusDe({ oil_change: { odometer: null, date: null } });
    assert.equal(alerta.status, "none");
    assert.equal(alerta.kmRemaining, null);
    assert.equal(alerta.daysRemaining, null);
  });

  test("km vencido ganha de data distante", () => {
    const alerta = statusDe({
      oil_change: { odometer: 9_500, date: "2026-12-31" },
    });
    assert.equal(alerta.status, "overdue");
  });

  test("data vencida ganha de km distante", () => {
    const alerta = statusDe({
      oil_change: { odometer: 50_000, date: "2026-01-01" },
    });
    assert.equal(alerta.status, "overdue");
  });

  test("sem odômetro conhecido, decide só pela data", () => {
    const alerta = statusDe(
      { oil_change: { odometer: 10_500, date: "2026-12-31" } },
      null as unknown as number
    );
    assert.equal(alerta.kmRemaining, null);
    assert.equal(alerta.status, "none");
  });

  test("sem reminders não há alerta nenhum", () => {
    assert.deepEqual(
      computeRemindersForMaintenance(manutencao(null), ODOMETRO_ATUAL, HOJE),
      []
    );
  });

  test("troca de pneus não tem lembrete, mesmo se vier no payload", () => {
    const alertas = computeRemindersForMaintenance(
      manutencao({ tire_change: { odometer: 10_010, date: null } }),
      ODOMETRO_ATUAL,
      HOJE
    );
    assert.deepEqual(alertas, []);
  });

  test("óleo e revisão geram um alerta cada", () => {
    const alertas = computeRemindersForMaintenance(
      manutencao({
        oil_change: { odometer: 10_100, date: null },
        general_inspection: { odometer: null, date: "2026-03-10" },
      }),
      ODOMETRO_ATUAL,
      HOJE
    );

    assert.deepEqual(
      alertas.map((a) => [a.reminderType, a.status]),
      [
        ["oil_change", "upcoming"],
        ["general_inspection", "upcoming"],
      ]
    );
  });
});

describe("getPendingAlerts", () => {
  test("junta várias manutenções e descarta as que não alertam", () => {
    const vencida = manutencao(
      { oil_change: { odometer: 9_000, date: null } },
      { id: "vencida" }
    );
    const tranquila = manutencao(
      { oil_change: { odometer: 50_000, date: null } },
      { id: "tranquila" }
    );
    const chegando = manutencao(
      { general_inspection: { odometer: null, date: "2026-03-20" } },
      { id: "chegando" }
    );

    const alertas = getPendingAlerts(
      [vencida, tranquila, chegando],
      ODOMETRO_ATUAL,
      HOJE
    );

    assert.deepEqual(
      alertas.map((a) => [a.maintenance.id, a.status]),
      [
        ["vencida", "overdue"],
        ["chegando", "upcoming"],
      ]
    );
  });

  test("lista vazia devolve lista vazia", () => {
    assert.deepEqual(getPendingAlerts([], ODOMETRO_ATUAL, HOJE), []);
  });

  test("descarta o lembrete já superado por uma manutenção mais nova", () => {
    const antiga = manutencao(
      { oil_change: { odometer: 9_500, date: null } },
      { id: "antiga" }
    );
    const nova = manutencao(null, { id: "nova", date: "2026-02-20" });

    assert.deepEqual(getPendingAlerts([nova, antiga], ODOMETRO_ATUAL, HOJE), []);
  });
});

describe("isReminderSuperseded", () => {
  const antiga = manutencao(
    { oil_change: { odometer: 9_500, date: null } },
    { id: "antiga" }
  );

  test("manutenção posterior do mesmo tipo supera o lembrete", () => {
    const nova = manutencao(null, { id: "nova", date: "2026-02-20" });
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, nova]), true);
  });

  test("manutenção posterior de outro tipo não supera", () => {
    const pneus = manutencao(null, {
      id: "pneus",
      date: "2026-02-20",
      types: ["tire_change"],
    });
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, pneus]), false);
  });

  test("manutenção anterior do mesmo tipo não supera", () => {
    const velha = manutencao(null, { id: "velha", date: "2025-12-01" });
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, velha]), false);
  });

  test("na mesma data, desempata pelo odômetro", () => {
    const depois = manutencao(null, { id: "depois", odometer: 9_100 });
    const antes = manutencao(null, { id: "antes", odometer: 8_900 });
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, depois]), true);
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, antes]), false);
  });

  test("com mesma data e mesmo km, desempata pela ordem de registro", () => {
    const refeita = manutencao(null, {
      id: "refeita",
      created_at: "2026-01-15T18:00:00Z",
    });
    assert.equal(isReminderSuperseded(antiga, "oil_change", [antiga, refeita]), true);
    assert.equal(isReminderSuperseded(refeita, "oil_change", [antiga, refeita]), false);
  });
});

describe("findSupersedingMaintenance", () => {
  const antiga = manutencao(
    { oil_change: { odometer: 9_500, date: null } },
    { id: "antiga" }
  );

  test("sem manutenção posterior do tipo, devolve null", () => {
    assert.equal(findSupersedingMaintenance(antiga, "oil_change", [antiga]), null);
  });

  test("com várias posteriores, devolve a primeira a refazer o serviço", () => {
    const fev = manutencao(null, { id: "fev", date: "2026-02-10" });
    const mar = manutencao(null, { id: "mar", date: "2026-03-10" });
    assert.equal(
      findSupersedingMaintenance(antiga, "oil_change", [mar, antiga, fev])?.id,
      "fev"
    );
  });
});

describe("listReminders", () => {
  test("inclui lembrete distante, que não gera alerta", () => {
    const m = manutencao({ oil_change: { odometer: 20_000, date: null } });
    const lista = listReminders([m], ODOMETRO_ATUAL, HOJE);
    assert.equal(lista.length, 1);
    assert.equal(lista[0].status, "none");
    assert.equal(lista[0].kmRemaining, 10_000);
    assert.equal(lista[0].supersededBy, null);
  });

  test("descarta lembrete sem km e sem data", () => {
    const m = manutencao({ oil_change: { odometer: null, date: null } });
    assert.deepEqual(listReminders([m], ODOMETRO_ATUAL, HOJE), []);
  });

  test("lista vazia devolve lista vazia", () => {
    assert.deepEqual(listReminders([], ODOMETRO_ATUAL, HOJE), []);
  });

  test("marca o superado com a manutenção que refez o serviço", () => {
    const antiga = manutencao(
      { oil_change: { odometer: 9_500, date: null } },
      { id: "antiga" }
    );
    const nova = manutencao(
      { oil_change: { odometer: 15_000, date: null } },
      { id: "nova", date: "2026-02-20" }
    );
    const lista = listReminders([nova, antiga], ODOMETRO_ATUAL, HOJE);
    assert.deepEqual(
      lista.map((e) => [e.maintenance.id, e.supersededBy?.id ?? null]),
      [
        ["nova", null],
        ["antiga", "nova"],
      ]
    );
  });

  test("ativos vêm do mais urgente ao mais folgado", () => {
    const ambos = (reminders: MaintenanceReminders) =>
      manutencao(reminders, { types: ["oil_change", "general_inspection"] });
    const ordem = (m: Maintenance) =>
      listReminders([m], ODOMETRO_ATUAL, HOJE).map((e) => e.status);

    assert.deepEqual(
      ordem(
        ambos({
          oil_change: { odometer: null, date: "2026-12-01" },
          general_inspection: { odometer: 10_300, date: null },
        })
      ),
      ["upcoming", "none"]
    );
    assert.deepEqual(
      ordem(
        ambos({
          oil_change: { odometer: 10_300, date: null },
          general_inspection: { odometer: 9_800, date: null },
        })
      ),
      ["overdue", "upcoming"]
    );
  });

  test("histórico vem depois dos ativos, do mais recente ao mais antigo", () => {
    const atual = manutencao(
      { oil_change: { odometer: 15_000, date: null } },
      { id: "atual", date: "2026-02-01" }
    );
    const velho = manutencao(
      { oil_change: { odometer: 5_000, date: null } },
      { id: "velho", date: "2025-06-01" }
    );
    const maisVelho = manutencao(
      { oil_change: { odometer: 1_000, date: null } },
      { id: "mais-velho", date: "2025-01-01" }
    );

    assert.deepEqual(
      listReminders([maisVelho, atual, velho], ODOMETRO_ATUAL, HOJE).map(
        (e) => e.maintenance.id
      ),
      ["atual", "velho", "mais-velho"]
    );
  });
});

describe("replaceReminder", () => {
  const ambos: MaintenanceReminders = {
    oil_change: { odometer: 9_500, date: null },
    general_inspection: { odometer: null, date: "2026-06-01" },
  };

  test("troca a meta só do tipo pedido", () => {
    assert.deepEqual(
      replaceReminder(ambos, "oil_change", { odometer: 15_000, date: null }),
      { ...ambos, oil_change: { odometer: 15_000, date: null } }
    );
  });

  test("sem nova meta, remove o tipo e mantém os outros", () => {
    assert.deepEqual(replaceReminder(ambos, "oil_change", null), {
      general_inspection: ambos.general_inspection,
    });
  });

  test("sem nenhum lembrete sobrando, devolve null", () => {
    assert.equal(
      replaceReminder({ oil_change: ambos.oil_change }, "oil_change", null),
      null
    );
  });
});

describe("normalizeMaintenance", () => {
  const valido = {
    id: "m1",
    vehicle_id: "v1",
    types: ["oil_change"],
    date: "2026-01-15",
    odometer: "9000",
    total_cost: "300.50",
    created_at: "2026-01-15T12:00:00Z",
  };

  test("converte os numéricos que o Postgres devolve como string", (t) => {
    t.mock.method(console, "warn", () => {});
    const m = normalizeMaintenance(valido);

    assert.equal(m?.odometer, 9_000);
    assert.equal(m?.total_cost, 300.5);
    assert.equal(m?.shop, null);
    assert.equal(m?.notes, null);
    assert.equal(m?.reminders, null);
    assert.deepEqual(m?.attachments, []);
  });

  test("lê os anexos do embed do PostgREST e descarta os inválidos", (t) => {
    t.mock.method(console, "warn", () => {});
    const anexo = {
      id: "a1",
      maintenance_id: "m1",
      storage_path: "u1/m1/a1.pdf",
      file_name: "nota.pdf",
      mime_type: "application/pdf",
      size_bytes: 1234,
      created_at: "2026-01-15T12:00:00Z",
    };
    const m = normalizeMaintenance({
      ...valido,
      maintenance_attachments: [anexo, { ...anexo, id: "a2", mime_type: "text/html" }],
    });

    assert.deepEqual(m?.attachments, [anexo]);
  });

  test("relê os anexos do formato já normalizado (cache local)", (t) => {
    t.mock.method(console, "warn", () => {});
    const primeira = normalizeMaintenance({
      ...valido,
      maintenance_attachments: [
        {
          id: "a1",
          maintenance_id: "m1",
          storage_path: "u1/m1/a1.jpg",
          file_name: "nota.jpg",
          mime_type: "image/jpeg",
          size_bytes: 500,
          created_at: "2026-01-15T12:00:00Z",
        },
      ],
    });

    assert.deepEqual(normalizeMaintenance(primeira), primeira);
  });

  test("preserva a marca de herdado da transferência", (t) => {
    t.mock.method(console, "warn", () => {});
    const herdada = normalizeMaintenance({
      ...valido,
      inherited_from_transfer_id: "t1",
    });
    assert.equal(herdada?.inherited_from_transfer_id, "t1");
    assert.equal(normalizeMaintenance(herdada)?.inherited_from_transfer_id, "t1");
    assert.equal(normalizeMaintenance(valido)?.inherited_from_transfer_id, null);
  });

  test("rejeita payload que não é objeto", (t) => {
    t.mock.method(console, "warn", () => {});
    assert.equal(normalizeMaintenance(null), null);
    assert.equal(normalizeMaintenance("m1"), null);
    assert.equal(normalizeMaintenance(undefined), null);
  });

  test("rejeita quando falta campo de texto obrigatório", (t) => {
    t.mock.method(console, "warn", () => {});
    for (const campo of ["id", "vehicle_id", "date", "created_at"]) {
      const sem = { ...valido, [campo]: undefined };
      assert.equal(normalizeMaintenance(sem), null, `passou sem ${campo}`);
    }
  });

  // Number(null) e Number("") são 0, não NaN — só o que vira NaN é rejeitado.
  // Na prática não chega null: odometer e total_cost são NOT NULL no schema.
  test("rejeita numérico que não converte", (t) => {
    t.mock.method(console, "warn", () => {});
    assert.equal(normalizeMaintenance({ ...valido, odometer: "abc" }), null);
    assert.equal(normalizeMaintenance({ ...valido, total_cost: undefined }), null);
    assert.equal(normalizeMaintenance({ ...valido, odometer: {} }), null);
  });

  test("rejeita quando não sobra nenhum tipo válido", (t) => {
    t.mock.method(console, "warn", () => {});
    assert.equal(normalizeMaintenance({ ...valido, types: [] }), null);
    assert.equal(normalizeMaintenance({ ...valido, types: ["lavagem"] }), null);
    assert.equal(normalizeMaintenance({ ...valido, types: "oil_change" }), null);
  });

  test("filtra tipos desconhecidos mas mantém o registro", (t) => {
    t.mock.method(console, "warn", () => {});
    const m = normalizeMaintenance({
      ...valido,
      types: ["oil_change", "lavagem", "tire_change"],
    });

    assert.deepEqual(m?.types, ["oil_change", "tire_change"]);
  });

  test("descarta shop e notes que não são texto", (t) => {
    t.mock.method(console, "warn", () => {});
    const m = normalizeMaintenance({ ...valido, shop: 42, notes: "revisão" });

    assert.equal(m?.shop, null);
    assert.equal(m?.notes, "revisão");
  });
});

describe("utilitários de formulário", () => {
  test("sanitizeDecimal tira tudo que não é número ou separador", () => {
    assert.equal(sanitizeDecimal("R$ 1.234,56"), "1.234,56");
    assert.equal(sanitizeDecimal("12abc3"), "123");
  });

  test("parseDecimal entende a vírgula brasileira", () => {
    assert.equal(parseDecimal("300,50"), 300.5);
    assert.equal(parseDecimal("300.50"), 300.5);
  });

  test("isMaintenanceType e isReminderable separam os tipos", () => {
    assert.equal(isMaintenanceType("oil_change"), true);
    assert.equal(isMaintenanceType("lavagem"), false);
    assert.equal(isReminderable("oil_change"), true);
    assert.equal(isReminderable("tire_change"), false);
  });
});

describe("upsertCachedMaintenance", () => {
  test("manutenção nova entra no topo e supera o alerta da antiga", () => {
    const antiga = manutencao(
      { oil_change: { odometer: 9_500, date: null } },
      { id: "antiga" }
    );
    assert.equal(getPendingAlerts([antiga], ODOMETRO_ATUAL, HOJE).length, 1);

    const nova = manutencao(
      { oil_change: { odometer: 11_000, date: null } },
      { id: "nova", date: "2026-02-20", odometer: 10_000 }
    );
    const lista = upsertCachedMaintenance([antiga], nova);

    assert.deepEqual(lista.map((m) => m.id), ["nova", "antiga"]);
    assert.deepEqual(getPendingAlerts(lista, ODOMETRO_ATUAL, HOJE), []);
  });

  test("edição substitui no lugar e mantém o que o registro salvo não traz", () => {
    // Como sai do `.select("*")` do update: sem os anexos, que são outra tabela.
    type Linha = { id: string; total_cost: number; attachments?: string[] };
    const cache: Linha[] = [
      { id: "outra", total_cost: 100, attachments: [] },
      { id: "m1", total_cost: 300, attachments: ["a1"] },
    ];

    const lista = upsertCachedMaintenance(cache, { id: "m1", total_cost: 350 });

    assert.deepEqual(lista, [
      { id: "outra", total_cost: 100, attachments: [] },
      { id: "m1", total_cost: 350, attachments: ["a1"] },
    ]);
  });

  test("sem cache, a lista é só a manutenção salva", () => {
    const nova = manutencao(null, { id: "nova" });
    assert.deepEqual(upsertCachedMaintenance(undefined, nova), [nova]);
  });
});
