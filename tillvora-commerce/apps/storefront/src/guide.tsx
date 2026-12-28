import React, { useEffect, useRef } from "react";
import en from "../../../../tillvora-pos/docs/USER_GUIDE_EN.md?raw";
import si from "../../../../tillvora-pos/docs/USER_GUIDE_SI.md?raw";
import buyEn from "../../../../tillvora-pos/docs/BUY_GUIDE_EN.md?raw";
import buySi from "../../../../tillvora-pos/docs/BUY_GUIDE_SI.md?raw";
import { L, type T2 } from "./content";
import { BUY_CH } from "./seo";
import { A } from "./site";
import { Shot, useNav } from "./ui";
/** Chapters of the video: when each begins, in seconds. Written by tools/make-guide-video.py. */
import times from "./guide-times.json";
import buyTimes from "./buy-times.json";
const CH: T2[] = [["Install", "ස්ථාපනය"], ["First set-up", "පළමු වතාවේ සැකසීම"], ["Add products", "භාණ්ඩ එකතු කිරීම"], ["Billing", "බිල් කිරීම"], ["Credit", "ණයට දීම"], ["Goods received", "බඩු ලැබුණාම"], ["Reports", "වාර්තා බැලීම"], ["Backup", "උපස්ථ ගැනීම"], ["Activate", "සක්‍රිය කිරීම"]];
const bold = (s: string) => s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
/** The same text as the PDF guide: headings, numbered and plain lists, bold words and pictures of the program. */
const parse = (md: string) => md.split(/^## /m).slice(1).map((s) => { const [h, ...rest] = s.split("\n"); return { h, lines: rest }; });
const Section: React.FC<{ lines: string[]; win: string }> = ({ lines, win }) => {
  const out: React.ReactNode[] = []; let list: { o: boolean; li: string[] } | null = null;
  const end = () => { if (list) { const T = list.o ? "ol" : "ul"; out.push(<T key={out.length}>{list.li.map((x) => <li key={x}>{bold(x)}</li>)}</T>); list = null; } };
  for (const l of lines) { const n = l.match(/^(\d+\.|-) (.*)$/), im = l.match(/^!\[(.*)\]\((.*)\)$/); if (n) { const o = n[1] !== "-"; if (!list || (list as { o: boolean }).o !== o) { end(); list = { o, li: [] }; } (list as { li: string[] }).li.push(n[2]); continue; } end(); if (im) out.push(<Shot key={out.length} title={im[2] === "buy-active" ? "TILLVORA POS" : im[2] === "buy-email" ? "Email" : win} name={im[2]} alt={im[1]} sizes="(max-width: 1020px) 94vw, 800px" />); else if (l.trim()) out.push(<p key={out.length}>{bold(l)}</p>); }
  end(); return <>{out}</>;
};
interface Film { t: T2; d: T2; file: string; md: T2; times: number[]; ch: T2[]; pdf: string; win: string }
const USE: Film = { t: ["How to use TILLVORA POS", "TILLVORA POS භාවිත කරන හැටි"], d: ["Watch it done in the real program, or read the steps below. The video has Sinhala captions and music, no speech.", "ඇත්ත මෘදුකාංගයෙන්ම කරන හැටි බලන්න, නැත්නම් පහළ පියවර කියවන්න. වීඩියෝවේ සිංහල උපසිරැසි සහ සංගීතය ඇත, කටහඬක් නැත."], file: "guide", md: [en, si], times, ch: CH, pdf: "User-Guide", win: "TILLVORA POS" };
const BUY: Film = { t: ["How to buy, download and activate", "මිලදී ගෙන, බාගෙන, සක්‍රිය කරන හැටි"], d: ["From choosing a package to the licence email and the first start. The video has Sinhala captions and music, no speech.", "පැකේජය තෝරන තැන සිට බලපත්‍රය එන email එක සහ සක්‍රිය කිරීම දක්වා. වීඩියෝවේ සිංහල උපසිරැසි සහ සංගීතය ඇත, කටහඬක් නැත."], file: "buy", md: [buyEn, buySi], times: buyTimes, ch: BUY_CH, pdf: "How-To-Buy", win: "pos.harshapex.com.lk" };
export const Guide: React.FC<{ buy?: boolean }> = ({ buy }) => {
  const f = buy ? BUY : USE, { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s), v = useRef<HTMLVideoElement>(null), secs = parse(L(lang, ...f.md));
  // Search results can open the video at a chapter: /guide?t=86
  useEffect(() => { const t = Number(new URLSearchParams(location.search).get("t")); if (t > 0 && v.current) { v.current.preload = "metadata"; v.current.currentTime = t; } }, []);
  const mm = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  return <><section className="dark page-h"><div className="wrap"><h1>{L(lang, ...f.t)}</h1><p className="lead">{L(lang, ...f.d)}</p>
      <div className="vid"><video ref={v} controls playsInline preload="none" poster={`/media/${f.file}-si.webp`} width="1920" height="1080" src={`/api/media/${f.file}-si.mp4`} /><ol className="vid-ch" aria-label={T("Parts of the video", "වීඩියෝවේ කොටස්")}>{f.ch.map((c, i) => <li key={c[0]}><button type="button" onClick={() => { const e = v.current!; e.currentTime = f.times[i]; void e.play(); }}><span>{mm(f.times[i])}</span>{L(lang, ...c)}</button></li>)}</ol></div></div></section>
    <div className="wrap sec guide"><nav aria-label={T("In this guide", "මෙම මාර්ගෝපදේශයේ")}><b>{T("In this guide", "මෙහි ඇති දේ")}</b>{secs.map((s, i) => <a key={s.h} href={`#g${i}`}>{s.h}</a>)}<A to={buy ? "/guide" : "/how-to-buy"}>{L(lang, ...(buy ? USE : BUY).t)}</A><a className="btn alt" href={`/media/${f.file}-${lang}.pdf`} download={`TILLVORA-${f.pdf}-${lang === "si" ? "Sinhala" : "English"}.pdf`}>{T("Download as PDF", "PDF එක බාගන්න")}</a></nav><div>{secs.map((s, i) => <section key={s.h} id={`g${i}`}><h2>{s.h}</h2><Section lines={s.lines} win={f.win} /></section>)}</div></div></>;
};
