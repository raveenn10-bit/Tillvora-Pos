import React, { useState } from "react";
import { useApp } from "@/store";
import { call, readFile, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { MICRO, money, plain, plainQty, qty, toCents, toMicro } from "@/lib/units";
import { Btn, Check, Field, Input, Modal, Note, Num, Page, Select, Table, Tabs, useAction, useLoad } from "@/ui";
import { when } from "@/lib/print";

const bad = (m: string): never => { throw new Error(m); };
const cents = (s: string, w: string) => (s.trim() ? toCents(s) ?? bad(`Check the ${w}`) : 0);
const micro = (s: string, w: string) => (s.trim() ? toMicro(s) ?? bad(`Check the ${w}`) : 0);

export const Inventory: React.FC = () => {
  const { can, has } = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [off, setOff] = useState(0);
  const { data, error, reload } = useLoad("product_list", { query: q, filter, offset: off, limit: 50, include_inactive: filter === "all" });
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [view, setView] = useState<Row | null>(null);
  const [imp, setImp] = useState(false);
  const act = useAction();
  const manage = can("inventory.manage");
  return (
    <Page title="Products & stock" actions={<><Input aria-label="Search" className="!w-56" placeholder={t("Search")} value={q} onChange={(e) => { setQ(e.target.value); setOff(0); }} /><Select aria-label="Filter" className="!w-36" value={filter} onChange={(e) => { setFilter(e.target.value); setOff(0); }}><option value="">{t("All")}</option><option value="low">{t("Low stock")}</option><option value="out">{t("Out of stock")}</option><option value="all">Including inactive</option></Select>{manage && <><Btn onClick={() => setImp(true)}>{t("Import")}</Btn><Btn kind="primary" onClick={() => setEdit("new")}>{t("Add product")}</Btn></>}</>}>
      {error && <Note kind="bad">{error}</Note>}
      <Table rows={data?.items ?? []} onRow={(r) => act.run(async () => setView(await call("product_get", { id: r.id })))} empty={q || filter ? undefined : t("No products yet. Add your first product or import a list.")} cols={[{ key: "product_code", label: "Code" }, { key: "name", label: "Item", render: (r) => <><b className="font-medium">{r.name}</b> {!r.is_active && <span className="tag">Inactive</span>}<div className="text-slate-500">{[r.name_si, r.generic_name, r.paint_color_code].filter(Boolean).join(" / ")}</div></> }, { key: "category", label: "Category" }, { key: "barcode", label: "Barcodes" },
        { key: "current_stock_micro", label: "Stock", right: true, render: (r) => <span className={r.current_stock_micro === 0 || (r.reorder_level_micro > 0 && r.current_stock_micro <= r.reorder_level_micro) ? "font-semibold text-rose-700 dark:text-rose-400" : ""}>{qty(r.current_stock_micro)} {r.base_unit_symbol}</span> }, ...(manage ? [{ key: "c", label: "Cost price", right: true, render: (r: Row) => money(r.cost_per_base_cents) }] : []), { key: "retail_price_cents", label: "Retail price", right: true, render: (r) => money(r.retail_price_cents) }]} />
      {!!data && data.total > 50 && <div className="flex justify-between items-center text-xs"><span>{off + 1}–{Math.min(off + 50, data.total)} / {data.total}</span><div className="flex gap-2"><Btn disabled={!off} onClick={() => setOff(off - 50)}>{t("Back")}</Btn><Btn disabled={off + 50 >= data.total} onClick={() => setOff(off + 50)}>{t("Next")}</Btn></div></div>}
      {has("promotions") && manage && <Promotions />}
      {edit && <ProductForm p={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(p) => { setEdit(null); setView(p); void reload(); }} />}
      {view && !edit && <ProductView p={view} onChange={(p) => { setView(p); void reload(); }} onEdit={() => setEdit(view)} onClose={() => setView(null)} />}
      {imp && <ImportModal onClose={() => { setImp(false); void reload(); }} />}
    </Page>
  );
};

const ProductForm: React.FC<{ p: Row | null; onClose: () => void; onSaved: (p: Row) => void }> = ({ p, onClose, onSaved }) => {
  const { config, has } = useApp();
  const units = config!.units as Row[];
  const prof = (config!.profiles as Row[]).find((x) => x.code === config!.business.business_type);
  const codes: string[] = JSON.parse(prof?.default_units_json ?? "[]");
  const usable = [...units.filter((u) => codes.includes(u.code)), ...units.filter((u) => !codes.includes(u.code) && u.dimension !== "SERVICE")];
  const s = (k: string) => (p?.[k] ?? "") as string;
  const [f, setF] = useState<Row>({ product_code: s("product_code"), name: s("name"), name_si: s("name_si"), generic_name: s("generic_name"), category: s("category"), brand: s("brand"), base_unit_id: p?.base_unit_id ?? usable[0]?.id, cost: p ? plain(p.cost_per_base_cents) : "", retail: p ? plain(p.retail_price_cents) : "", wholesale: p?.wholesale_price_cents ? plain(p.wholesale_price_cents) : "", mrp: p?.mrp_cents ? plain(p.mrp_cents) : "", tax: p?.tax_rate_bps ? plain(p.tax_rate_bps) : "", reorder: p?.reorder_level_micro ? plainQty(p.reorder_level_micro) : "", opening: "",
    allow_fraction: p ? !!p.allow_fractional_qty : false, track_batches: !!p?.track_batches, track_serials: !!p?.track_serials, restricted: !!p?.is_restricted_sale, warranty: String(p?.warranty_months ?? 0), strength: s("strength"), dosage_form: s("dosage_form"), paint_color_code: s("paint_color_code"), paint_finish: s("paint_finish"), paint_series: s("paint_series"), manufacturer_code: s("manufacturer_code"), barcodes: ((p?.barcodes ?? []) as Row[]).map((b) => b.barcode).join("\n"), active: p ? !!p.is_active : true, supplier_id: p?.default_supplier_id ?? null });
  const [packs, setPacks] = useState<Row[]>(((p?.units ?? []) as Row[]).filter((u) => u.conversion_to_base_micro).map((u) => ({ unit_id: u.unit_id, size: plainQty(u.conversion_to_base_micro), price: u.selling_price_cents ? plain(u.selling_price_cents) : "", whole: u.wholesale_price_cents ? plain(u.wholesale_price_cents) : "" })));
  const [vars, setVars] = useState<Row[]>(((p?.variants ?? []) as Row[]).map((v) => ({ id: v.id, name: v.variant_name, delta: (v.price_delta_cents < 0 ? "-" : "") + plain(Math.abs(v.price_delta_cents)) })));
  const act = useAction();
  const [err, setErr] = useState<string | null>(null);
  const up = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const T = (k: string, l: string, hint?: string) => <Field label={l} hint={hint}><Input value={f[k]} onChange={up(k)} /></Field>;
  const N = (k: string, l: string, q = false) => <Field label={l}><Num qty={q} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} /></Field>;
  const C = (k: string, l: string) => <Check label={l} checked={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />;
  const save = () => act.run(async () => {
    setErr(null);
    try {
      const signed = (x: string) => (x.trim().startsWith("-") ? -cents(x.trim().slice(1), "variant price") : cents(x, "variant price"));
      onSaved(await call("product_save", { id: p?.id, product_code: f.product_code, name: f.name, name_si: f.name_si, generic_name: f.generic_name, category: f.category, brand: f.brand, base_unit_id: f.base_unit_id, cost_cents: cents(f.cost, "cost price"), retail_cents: cents(f.retail, "retail price"), wholesale_cents: cents(f.wholesale, "wholesale price"), mrp_cents: cents(f.mrp, "MRP"), tax_bps: cents(f.tax, "tax"), reorder_micro: micro(f.reorder, "reorder level"), opening_stock_micro: micro(f.opening, "opening stock"),
        allow_fraction: f.allow_fraction, track_batches: f.track_batches, track_serials: f.track_serials, restricted: f.restricted, warranty_months: Number(f.warranty) || 0, strength: f.strength, dosage_form: f.dosage_form, paint_color_code: f.paint_color_code, paint_finish: f.paint_finish, paint_series: f.paint_series, manufacturer_code: f.manufacturer_code, barcodes: f.barcodes.split("\n"), active: f.active, supplier_id: f.supplier_id,
        units: packs.map((u) => ({ unit_id: u.unit_id, conversion_micro: micro(u.size, "pack size"), price_cents: cents(u.price, "pack price"), wholesale_cents: cents(u.whole, "pack price") })), variants: vars.map((v) => ({ id: v.id, name: v.name, price_delta_cents: signed(v.delta) })) }));
    } catch (e) { setErr((e as Error).message); }
  });
  const base = units.find((u) => u.id === f.base_unit_id);
  return (
    <Modal wide title={p ? p.name : t("Add product")} onClose={onClose} footer={<><Btn onClick={onClose}>{t("Cancel")}</Btn><Btn kind="primary" busy={act.busy} onClick={save}>{t("Save")}</Btn></>}>
      {err && <div className="mb-3"><Note kind="bad">{err}</Note></div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Product name" className="col-span-2"><Input data-autofocus value={f.name} onChange={up("name")} /></Field><Field label="Name in Sinhala" className="col-span-2"><Input value={f.name_si} onChange={up("name_si")} /></Field>
        {T("product_code", "Code", p ? undefined : "Left empty, a code is given")}<Field label="Stock unit"><Select value={f.base_unit_id} onChange={(e) => { const u = units.find((x) => x.id === Number(e.target.value))!; setF({ ...f, base_unit_id: u.id, allow_fraction: ["WEIGHT", "VOLUME", "LENGTH", "AREA"].includes(u.dimension) }); }}>{usable.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.symbol})</option>)}</Select></Field>{T("category", "Category")}{T("brand", "Brand")}
        {N("cost", `Cost price`)}{N("retail", "Retail price")}{N("wholesale", "Wholesale price")}{N("tax", "Tax %")}
        {!p && !f.track_batches && !f.track_serials && !vars.length && N("opening", "Opening stock", true)}{N("reorder", "Reorder at", true)}{has("pharmacy_fields") && N("mrp", "MRP")}
        <Field label="Barcodes" hint="One on each line"><textarea className="input h-[58px]" value={f.barcodes} onChange={(e) => setF({ ...f, barcodes: e.target.value })} /></Field>
        {has("pharmacy_fields") && <>{T("generic_name", "Generic name")}{T("strength", "Strength")}{T("dosage_form", "Form")}</>}{has("paint_fields") && <>{T("paint_color_code", "Colour code")}{T("paint_finish", "Finish")}{T("paint_series", "Series")}</>}{(has("serial_imei") || f.track_serials) && <Field label="Warranty (months)"><Input type="number" min={0} value={f.warranty} onChange={up("warranty")} /></Field>}
        {T("manufacturer_code", "Part number")}
      </div>
      <div className="flex flex-wrap gap-x-5 mt-3">{C("allow_fraction", "Sell in fractions (kg, m, L)")}{(has("batch_expiry") || f.track_batches) && C("track_batches", "Track batches and expiry")}{(has("serial_imei") || f.track_serials) && C("track_serials", "Track serial / IMEI")}{has("pharmacy_fields") && C("restricted", "Restricted sale")}{C("active", "Sold in store")}</div>
      <h3 className="font-semibold text-xs mt-4 mb-1">Other selling units</h3>
      <p className="text-xs text-slate-500 mb-2">For example 1 carton = 24 {base?.symbol}. Weight, volume and length units convert by themselves.</p>
      {packs.map((u, i) => <div key={i} className="flex gap-2 mb-2 items-end"><Field label="Unit" className="w-40"><Select value={u.unit_id} onChange={(e) => setPacks(packs.map((x, n) => (n === i ? { ...x, unit_id: Number(e.target.value) } : x)))}>{units.filter((x) => x.id !== f.base_unit_id && x.dimension !== "SERVICE").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>{([["size", `Contains (${base?.symbol})`, true], ["price", "Retail price", false], ["whole", "Wholesale price", false]] as const).map(([k, l, q]) => <Field key={k} label={l} className="w-32"><Num qty={q} value={u[k]} onChange={(v) => setPacks(packs.map((x, n) => (n === i ? { ...x, [k]: v } : x)))} /></Field>)}<Btn onClick={() => setPacks(packs.filter((_, n) => n !== i))}>{t("Delete")}</Btn></div>)}
      <Btn onClick={() => setPacks([...packs, { unit_id: units.find((u) => u.code === "BOX")!.id, size: "", price: "", whole: "" }])}>Add selling unit</Btn>
      {(has("variants") || vars.length > 0) && <><h3 className="font-semibold text-xs mt-4 mb-2">Sizes and colours</h3>{vars.map((v, i) => <div key={i} className="flex gap-2 mb-2"><Input aria-label="Variant" placeholder="XL / Blue" value={v.name} onChange={(e) => setVars(vars.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} /><Input aria-label="Price difference" className="!w-32 text-right" placeholder="+0.00" value={v.delta} onChange={(e) => setVars(vars.map((x, n) => (n === i ? { ...x, delta: e.target.value } : x)))} /><Btn onClick={() => setVars(vars.filter((_, n) => n !== i))}>{t("Delete")}</Btn></div>)}<Btn onClick={() => setVars([...vars, { name: "", delta: "" }])}>Add size / colour</Btn></>}
    </Modal>
  );
};

const ProductView: React.FC<{ p: Row; onChange: (p: Row) => void; onEdit: () => void; onClose: () => void }> = ({ p, onChange, onEdit, onClose }) => {
  const { can, config } = useApp();
  const [tab, setTab] = useState("m");
  const [m, setM] = useState<null | "in" | "adj" | "price">(null);
  const act = useAction();
  const [f, setF] = useState<Row>({ kind: "COUNT", unit_id: p.base_unit_id, tier: "SCHEDULED" });
  const cust = useLoad<Row[]>("customer_list", {}, m === "price");
  const sub = `${qty(p.current_stock_micro)} ${p.base_unit_symbol}`;
  const go = (cmd: string, args: () => Row) => act.run(async () => { onChange(await call(cmd, { product_id: p.id, ...args() })); setM(null); setF({ kind: "COUNT", unit_id: p.base_unit_id, tier: "SCHEDULED" }); }, "Saved.");
  const unitSel = <Field label="Unit"><Select value={f.unit_id} onChange={(e) => setF({ ...f, unit_id: Number(e.target.value) })}>{p.units.map((u: Row) => <option key={u.unit_id} value={u.unit_id}>{u.symbol}</option>)}</Select></Field>;
  const varSel = p.variants.length > 0 && <Field label="Size / colour"><Select value={f.variant_id ?? ""} onChange={(e) => setF({ ...f, variant_id: Number(e.target.value) || undefined })}><option value="" />{p.variants.map((v: Row) => <option key={v.id} value={v.id}>{v.variant_name} ({qty(v.stock_micro)})</option>)}</Select></Field>;
  if (m === "in") return <Modal title={`${t("Receive stock")}: ${p.name}`} onClose={() => setM(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => go("stock_opening", () => ({ variant_id: f.variant_id, unit_id: f.unit_id, qty_micro: micro(f.q ?? "", "quantity"), unit_cost_cents: cents(f.cost ?? "", "cost"), batch_number: f.batch, expiry_date: f.exp || null, serials: (f.serials ?? "").split("\n") }))}>{t("Save")}</Btn>}>
    <div className="grid grid-cols-2 gap-3"><Field label="Qty"><Num qty value={f.q ?? ""} onChange={(v) => setF({ ...f, q: v })} /></Field>{unitSel}<Field label="Cost price"><Num value={f.cost ?? ""} onChange={(v) => setF({ ...f, cost: v })} /></Field>{varSel}{!!p.track_batches && <><Field label="Batch number"><Input value={f.batch ?? ""} onChange={(e) => setF({ ...f, batch: e.target.value })} /></Field><Field label="Expiry"><Input type="date" value={f.exp ?? ""} onChange={(e) => setF({ ...f, exp: e.target.value })} /></Field></>}{!!p.track_serials && <Field label="Serial / IMEI" hint="One on each line" className="col-span-2"><textarea className="input h-28" value={f.serials ?? ""} onChange={(e) => setF({ ...f, serials: e.target.value })} /></Field>}</div><p className="text-xs text-slate-500 mt-3">Use this for stock you already have. Record supplier deliveries under Purchases.</p></Modal>;
  if (m === "adj") return <Modal title={`${t("Adjust stock")}: ${p.name}`} onClose={() => setM(null)} footer={<Btn kind="primary" busy={act.busy} disabled={!f.reason} onClick={() => go("stock_adjust", () => ({ kind: f.kind, variant_id: f.variant_id, batch_id: f.batch_id, serial_id: f.serial_id, unit_id: f.unit_id, qty_micro: p.track_serials ? MICRO : micro(f.q ?? "", "quantity"), reason: f.reason }))}>{t("Save")}</Btn>}>
    <div className="grid grid-cols-2 gap-3"><Field label="Status"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{!p.track_serials && <option value="COUNT">Counted quantity</option>}{!p.track_serials && <option value="ADJUSTMENT_IN">Add</option>}<option value="ADJUSTMENT_OUT">Remove</option><option value="DAMAGED">{t("Damaged")}</option>{!!p.track_batches && <option value="EXPIRED_QUARANTINE">{t("Expired")}</option>}</Select></Field>{varSel}
      {!!p.track_batches && <Field label="Batch number"><Select value={f.batch_id ?? ""} onChange={(e) => setF({ ...f, batch_id: Number(e.target.value) || undefined })}><option value="" />{p.batches.map((b: Row) => <option key={b.id} value={b.id}>{b.batch_number} ({qty(b.qty_remaining_micro)})</option>)}</Select></Field>}
      {p.track_serials ? <Field label="Serial / IMEI"><Select value={f.serial_id ?? ""} onChange={(e) => setF({ ...f, kind: f.kind === "COUNT" ? "ADJUSTMENT_OUT" : f.kind, serial_id: Number(e.target.value) || undefined })}><option value="" />{p.serials.filter((s: Row) => ["IN_STOCK", "RETURNED"].includes(s.status)).map((s: Row) => <option key={s.id} value={s.id}>{s.serial_no}</option>)}</Select></Field> : <><Field label="Qty"><Num qty value={f.q ?? ""} onChange={(v) => setF({ ...f, q: v })} /></Field>{unitSel}</>}
      <Field label="Reason" className="col-span-2"><Input value={f.reason ?? ""} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field></div></Modal>;
  if (m === "price") return <Modal title={`Special price: ${p.name}`} onClose={() => setM(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => go("special_price", () => ({ tier: f.tier, customer_id: f.tier === "CUSTOMER" ? f.customer_id : null, unit_id: f.unit_id === p.base_unit_id ? null : f.unit_id, price_cents: cents(f.price ?? "", "price"), from: f.from || null, to: f.to || null }))}>{t("Save")}</Btn>}>
    <div className="grid grid-cols-2 gap-3"><Field label="For"><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}><option value="SCHEDULED">Everyone, between dates</option><option value="WHOLESALE">Wholesale</option><option value="CUSTOMER">One customer</option></Select></Field>{f.tier === "CUSTOMER" && <Field label="Customer"><Select value={f.customer_id ?? ""} onChange={(e) => setF({ ...f, customer_id: Number(e.target.value) || null })}><option value="" />{cust.data?.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</Select></Field>}{unitSel}<Field label="Price"><Num value={f.price ?? ""} onChange={(v) => setF({ ...f, price: v })} /></Field><Field label="From"><Input type="date" value={f.from ?? ""} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="To"><Input type="date" value={f.to ?? ""} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div></Modal>;
  const tz = config!.business.timezone;
  return (
    <Modal wide title={`${p.product_code}  ${p.name}`} onClose={onClose} footer={<>{can("inventory.adjust") && <><Btn onClick={() => setM("in")}>{t("Receive stock")}</Btn><Btn onClick={() => setM("adj")}>{t("Adjust stock")}</Btn></>}{can("inventory.manage") && <><Btn onClick={() => setM("price")}>Special price</Btn><Btn kind="primary" onClick={onEdit}>{t("Edit")}</Btn></>}</>}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs mb-3">{[["Stock", sub], ["Retail price", money(p.retail_price_cents)], ["Wholesale price", money(p.wholesale_price_cents)], ...(p.cost_per_base_cents !== undefined ? [["Cost price", money(p.cost_per_base_cents)]] : [])].map(([a, b]) => <div key={a}><div className="text-slate-500">{t(a)}</div><div className="text-sm font-semibold tabular-nums">{b}</div></div>)}</div>
      <Tabs value={tab} onChange={setTab} tabs={[["m", "Movements"], ...(p.track_batches ? [["b", "Batches"] as [string, string]] : []), ...(p.track_serials ? [["s", "Serials"] as [string, string]] : []), ["p", "Special prices"]]} />
      <div className="mt-2">
        {tab === "m" && <Table rows={p.movements ?? []} cols={[{ key: "created_at", label: "Date", render: (r) => when(r.created_at, tz) }, { key: "movement_type", label: "Description", render: (r) => `${r.movement_type.toLowerCase().replace(/_/g, " ")}${r.notes ? `: ${r.notes}` : ""}` }, { key: "user_name", label: "Cashier" }, { key: "qty_delta_micro", label: "Qty", right: true, render: (r) => qty(r.qty_delta_micro) }, { key: "balance_after_micro", label: "Balance", right: true, render: (r) => qty(r.balance_after_micro) }]} />}
        {tab === "b" && <Table rows={p.batches} cols={[{ key: "batch_number", label: "Batch number" }, { key: "expiry_date", label: "Expiry" }, { key: "status", label: "Status", render: (r) => (r.expiry_date && r.expiry_date < config!.today && r.qty_remaining_micro > 0 ? "EXPIRED" : r.status) }, { key: "q", label: "Stock", right: true, render: (r) => qty(r.qty_remaining_micro) }, { key: "a", label: "", render: (r) => can("inventory.manage") && ["ACTIVE", "QUARANTINED", "EXPIRED"].includes(r.status) && <Btn className="!py-1" onClick={() => go("batch_status", () => ({ id: r.id, status: r.status === "ACTIVE" ? "QUARANTINED" : "ACTIVE", reason: "Changed from product screen" }))}>{r.status === "ACTIVE" ? "Quarantine" : "Release"}</Btn> }]} />}
        {tab === "s" && <Table rows={p.serials} cols={[{ key: "serial_no", label: "Serial / IMEI" }, { key: "status", label: "Status" }]} />}
        {tab === "p" && <Table rows={p.special_prices} cols={[{ key: "price_tier", label: "For", render: (r) => r.customer_name ?? r.price_tier.toLowerCase() }, { key: "unit_code", label: "Unit", render: (r) => r.unit_code ?? p.base_unit_code }, { key: "effective_from", label: "From" }, { key: "effective_to", label: "To" }, { key: "price_cents", label: "Price", right: true, render: (r) => money(r.price_cents) }]} />}
      </div>
    </Modal>
  );
};

const ImportModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [file, setFile] = useState<{ file: string; data: string } | null>(null);
  const [r, setR] = useState<Row | null>(null);
  const act = useAction();
  return <Modal wide title={t("Import")} onClose={onClose} footer={<Btn kind="primary" busy={act.busy} disabled={!file || !r || r.errors.length > 0 || !r.valid || r.committed} onClick={() => act.run(async () => setR(await call("product_import", { ...file, commit: true })))}>Import {r?.valid ?? ""} products</Btn>}>
    <p className="text-xs mb-2">Use an Excel (.xlsx) or CSV file. The first row holds these headings; only name, unit and retail_price are required:</p>
    <code className="block text-xs p-2 mb-3 rounded bg-slate-100 dark:bg-slate-800 select-all">code, name, name_si, category, brand, barcode, unit, cost, retail_price, wholesale_price, tax_percent, opening_stock, reorder_level</code>
    <input type="file" accept=".xlsx,.csv" className="text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; setR(null); void act.run(async () => { const x = { file: f.name, data: await readFile(f) }; setFile(x); setR(await call("product_import", x)); }); }} />
    {r && <div className="mt-3 space-y-2">{r.committed ? <Note kind="ok">{r.valid} products imported.</Note> : r.errors.length ? <Note kind="bad">Fix these rows and choose the file again. Nothing has been imported.</Note> : <Note kind="ok">{r.valid} products are ready to import.</Note>}{r.errors.length > 0 && <Table rows={r.errors} cols={[{ key: "row", label: "Row" }, { key: "name", label: "Item" }, { key: "error", label: "Problem" }]} />}</div>}
  </Modal>;
};

const Promotions: React.FC = () => {
  const { data, setData } = useLoad<Row[]>("promo_list");
  const products = useLoad("product_list", { limit: 200 });
  const [e, setE] = useState<Row | null>(null);
  const act = useAction();
  const save = (x: Row) => act.run(async () => {
    const rules: Row = { product_id: Number(x.product_id) };
    if (x.promo_type === "PERCENT") rules.percent_bps = cents(x.v, "percentage"); else if (x.promo_type === "FIXED") rules.amount_cents = cents(x.v, "amount"); else { rules.buy = Number(x.buy) || 1; rules.get = Number(x.get) || 1; }
    setData(await call("promo_save", { id: x.id, name: x.name, promo_type: x.promo_type, rules, starts_at: x.starts_at || null, ends_at: x.ends_at || null, active: x.active })); setE(null);
  });
  const load = (r: Row) => { const k = JSON.parse(r.rules_json); return { ...r, product_id: k.product_id, v: plain(k.percent_bps ?? k.amount_cents ?? 0), buy: k.buy, get: k.get, active: !!r.is_active }; };
  return <section className="space-y-2 pt-3"><div className="flex justify-between items-center"><h2 className="font-semibold text-sm">Promotions</h2><Btn onClick={() => setE({ name: "", promo_type: "PERCENT", v: "", active: true })}>Add promotion</Btn></div>
    <Table rows={data ?? []} onRow={(r) => setE(load(r))} empty="No promotions." cols={[{ key: "name", label: "Name" }, { key: "promo_type", label: "Rules", render: (r) => { const k = load(r); return r.promo_type === "BOGO" ? `Buy ${k.buy}, get ${k.get} free` : r.promo_type === "PERCENT" ? `${k.v}% off` : `${k.v} off each`; } }, { key: "starts_at", label: "From" }, { key: "ends_at", label: "To" }, { key: "is_active", label: "Status", render: (r) => (r.is_active ? "On" : "Off") }]} />
    {e && <Modal title="Promotion" onClose={() => setE(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => save(e)}>{t("Save")}</Btn>}><div className="grid grid-cols-2 gap-3"><Field label="Name"><Input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field><Field label="Item"><Select value={e.product_id ?? ""} onChange={(x) => setE({ ...e, product_id: x.target.value })}><option value="" />{products.data?.items.map((p: Row) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><Field label="Type"><Select value={e.promo_type} onChange={(x) => setE({ ...e, promo_type: x.target.value })}><option value="PERCENT">Percentage off</option><option value="FIXED">Amount off each</option><option value="BOGO">Buy some, get some free</option></Select></Field>{e.promo_type === "BOGO" ? <div className="flex gap-2"><Field label="Buy"><Input type="number" min={1} value={e.buy ?? 1} onChange={(x) => setE({ ...e, buy: x.target.value })} /></Field><Field label="Free"><Input type="number" min={1} value={e.get ?? 1} onChange={(x) => setE({ ...e, get: x.target.value })} /></Field></div> : <Field label={e.promo_type === "PERCENT" ? "Percent" : "Amount"}><Num value={e.v} onChange={(v) => setE({ ...e, v })} /></Field>}<Field label="From"><Input type="date" value={e.starts_at ?? ""} onChange={(x) => setE({ ...e, starts_at: x.target.value })} /></Field><Field label="To"><Input type="date" value={e.ends_at ?? ""} onChange={(x) => setE({ ...e, ends_at: x.target.value })} /></Field><Check label="Running" checked={e.active} onChange={(v) => setE({ ...e, active: v })} /></div></Modal>}
  </section>;
};

const CATS: [string, string][] = [["PRINTING", "Printing (by page)"], ["PHOTOCOPY", "Photocopy (by page)"], ["SCAN", "Scanning (by page)"], ["LAMINATING", "Laminating"], ["BINDING", "Binding"], ["TYPING", "Typing"], ["REPAIR", "Repair work"], ["OTHER", "Other service"]];
export const Services: React.FC = () => {
  const { data, error, setData } = useLoad<Row[]>("service_list", { all: true });
  const products = useLoad("product_list", { limit: 200 });
  const [e, setE] = useState<Row | null>(null);
  const act = useAction();
  const edit = (r: Row) => setE({ id: r.id, name: r.name, name_si: r.name_si ?? "", category: r.category, price: plain(r.default_price_cents), pid: r.consumes_product_id ?? "", use: r.consume_qty_per_unit_micro ? plainQty(r.consume_qty_per_unit_micro) : "1", active: !!r.is_active, rules: r.rules.map((x: Row) => ({ ...x, min: String(x.min_qty), max: x.max_qty ? String(x.max_qty) : "", rate: plain(x.unit_price_cents) })) });
  const rule = (i: number, p: Row) => setE({ ...e!, rules: e!.rules.map((x: Row, n: number) => (n === i ? { ...x, ...p } : x)) });
  const pick = (r: Row, i: number, k: string, v: [string, string][]) => <Select aria-label={k} className="!py-1" value={r[k] ?? ""} onChange={(x) => rule(i, { [k]: x.target.value || null })}><option value="">Any</option>{v.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select>;
  const save = () => act.run(async () => { setData(await call("service_save", { id: e!.id, name: e!.name, name_si: e!.name_si, category: e!.category, price_cents: cents(e!.price, "price"), consumes_product_id: e!.pid ? Number(e!.pid) : null, consume_micro: e!.pid ? micro(e!.use, "stock used") : 0, active: e!.active, rules: e!.rules.map((r: Row) => ({ paper_size: r.paper_size, print_side: r.print_side, color_mode: r.color_mode, min_qty: Number(r.min) || 1, max_qty: r.max ? Number(r.max) : null, unit_price_cents: cents(r.rate, "rate") })) })); setE(null); }, "Saved.");
  return (
    <Page title="Services & rates" actions={<Btn kind="primary" onClick={() => setE({ name: "", name_si: "", category: "PRINTING", price: "", pid: "", use: "1", active: true, rules: [] })}>Add service</Btn>}>
      {error && <Note kind="bad">{error}</Note>}
      <Table rows={data ?? []} onRow={edit} empty="No services yet. Add printing, photocopy, laminating or any other work you charge for." cols={[{ key: "name", label: "Service", render: (r) => <>{r.name} {!r.is_active && <span className="tag">Inactive</span>}</> }, { key: "category", label: "Category", render: (r) => CATS.find((c) => c[0] === r.category)?.[1] ?? r.category }, { key: "consumes_name", label: "Uses stock" }, { key: "r", label: "Rates", render: (r) => `${r.rules.length}` }, { key: "p", label: "Price", right: true, render: (r) => money(r.default_price_cents) }]} />
      {e && <Modal wide title={e.name || "Add service"} onClose={() => setE(null)} footer={<Btn kind="primary" busy={act.busy} onClick={save}>{t("Save")}</Btn>}>
        <div className="grid grid-cols-3 gap-3"><Field label="Service"><Input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field><Field label="Name in Sinhala"><Input value={e.name_si} onChange={(x) => setE({ ...e, name_si: x.target.value })} /></Field><Field label="Category"><Select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>{CATS.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></Field><Field label="Standard rate" hint="Used when no rate below matches"><Num value={e.price} onChange={(v) => setE({ ...e, price: v })} /></Field><Field label="Uses stock (for example paper)"><Select value={e.pid} onChange={(x) => setE({ ...e, pid: x.target.value })}><option value="">None</option>{products.data?.items.filter((p: Row) => !p.track_batches && !p.track_serials && !p.variants.length).map((p: Row) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>{e.pid && <Field label="Used per sheet or job"><Num qty value={e.use} onChange={(v) => setE({ ...e, use: v })} /></Field>}</div>
        <h3 className="font-semibold text-xs mt-4 mb-2">Rate table</h3>
        <Table rows={e.rules.map((r: Row, i: number) => ({ ...r, id: i }))} empty="Add rates for paper size, colour, sides and quantity." cols={[{ key: "a", label: "Paper", render: (r) => pick(r, r.id, "paper_size", [["A4", "A4"], ["A3", "A3"], ["LEGAL", "Legal"], ["LETTER", "Letter"]]) }, { key: "b", label: "Colour", render: (r) => pick(r, r.id, "color_mode", [["BW", "B/W"], ["COLOR", "Colour"]]) }, { key: "c", label: "Sides", render: (r) => pick(r, r.id, "print_side", [["SINGLE", "1"], ["DOUBLE", "2"]]) }, { key: "d", label: "From", render: (r) => <Input aria-label="From pages" className="!py-1 !w-20" value={r.min} onChange={(x) => rule(r.id, { min: x.target.value })} /> }, { key: "e", label: "To", render: (r) => <Input aria-label="To pages" className="!py-1 !w-20" value={r.max} onChange={(x) => rule(r.id, { max: x.target.value })} /> }, { key: "f", label: "Price", render: (r) => <Num aria-label="Rate" className="!py-1 !w-24" value={r.rate} onChange={(v) => rule(r.id, { rate: v })} /> }, { key: "g", label: "", render: (r) => <Btn className="!py-1" onClick={() => setE({ ...e, rules: e.rules.filter((_: Row, n: number) => n !== r.id) })}>{t("Delete")}</Btn> }]} />
        <div className="flex justify-between mt-2"><Btn onClick={() => setE({ ...e, rules: [...e.rules, { paper_size: "A4", color_mode: "BW", print_side: null, min: "1", max: "", rate: "" }] })}>Add rate</Btn><Check label="Offered" checked={e.active} onChange={(v) => setE({ ...e, active: v })} /></div>
      </Modal>}
    </Page>
  );
};
