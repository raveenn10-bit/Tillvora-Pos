import React, { useEffect, useRef } from "react";
import en from "../../../../tillvora-pos/docs/USER_GUIDE_EN.md?raw";
import si from "../../../../tillvora-pos/docs/USER_GUIDE_SI.md?raw";
import { L, type T2 } from "./content";
import { Shot, useNav } from "./ui";
/** Chapters of the video: when each begins, in seconds. Written by tools/make-guide-video.py. */
import times from "./guide-times.json";
const CH: T2[] = [["Install", "ස්ථාපනය"], ["First set-up", "පළමු වතාවේ සැකසීම"], ["Add products", "භාණ්ඩ එකතු කිරීම"], ["Billing", "බිල් කිරීම"], ["Credit", "ණයට දීම"], ["Goods received", "බඩු ලැබුණාම"], ["Reports", "වාර්තා බැලීම"], ["Backup", "උපස්ථ ගැනීම"], ["Activate", "සක්‍රිය කිරීම"]];
const bold = (s: string) => s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
/** The same text as the PDF guide: headings, numbered and plain lists, bold words and pictures of the program. */
const parse = (md: string) => md.split(/^## /m).slice(1).map((s) => { const [h, ...rest] = s.split("\n"); return { h, lines: rest }; });
const Section: React.FC<{ lines: string[] }> = ({ lines }) => {
  const out: React.ReactNode[] = []; let list: { o: boolean; li: string[] } | null = null;
  const end = () => { if (list) { const T = list.o ? "ol" : "ul"; out.push(<T key={out.length}>{list.li.map((x) => <li key={x}>{bold(x)}</li>)}</T>); list = null; } };
  for (const l of lines) { const n = l.match(/^(\d+\.|-) (.*)$/), im = l.match(/^!\[(.*)\]\((.*)\)$/); if (n) { const o = n[1] !== "-"; if (!list || (list as { o: boolean }).o !== o) { end(); list = { o, li: [] }; } (list as { li: string[] }).li.push(n[2]); continue; } end(); if (im) out.push(<Shot key={out.length} name={im[2]} alt={im[1]} sizes="(max-width: 1020px) 94vw, 800px" />); else if (l.trim()) out.push(<p key={out.length}>{bold(l)}</p>); }
  end(); return <>{out}</>;
};
export const Guide: React.FC = () => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s), v = useRef<HTMLVideoElement>(null), secs = parse(lang === "si" ? si : en);
  // Search results can open the video at a chapter: /guide?t=86
  useEffect(() => { const t = Number(new URLSearchParams(location.search).get("t")); if (t > 0 && v.current) { v.current.preload = "metadata"; v.current.currentTime = t; } }, []);
  const mm = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  return <><section className="dark page-h"><div className="wrap"><h1>{T("How to use TILLVORA POS", "TILLVORA POS භාවිත කරන හැටි")}</h1><p className="lead">{T("Watch it done in the real program, or read the steps below. The video has Sinhala captions and music, no speech.", "ඇත්ත මෘදුකාංගයෙන්ම කරන හැටි බලන්න, නැත්නම් පහළ පියවර කියවන්න. වීඩියෝවේ සිංහල උපසිරැසි සහ සංගීතය ඇත, කටහඬක් නැත.")}</p>
      <div className="vid"><video ref={v} controls playsInline preload="none" poster="/media/guide-si.webp" width="1920" height="1080" src="/api/media/guide-si.mp4" /><ol className="vid-ch" aria-label={T("Parts of the video", "වීඩියෝවේ කොටස්")}>{CH.map((c, i) => <li key={c[0]}><button type="button" onClick={() => { const e = v.current!; e.currentTime = times[i]; void e.play(); }}><span>{mm(times[i])}</span>{L(lang, ...c)}</button></li>)}</ol></div></div></section>
    <div className="wrap sec guide"><nav aria-label={T("In this guide", "මෙම මාර්ගෝපදේශයේ")}><b>{T("In this guide", "මෙහි ඇති දේ")}</b>{secs.map((s, i) => <a key={s.h} href={`#g${i}`}>{s.h}</a>)}<a className="btn alt" href={`/media/guide-${lang}.pdf`} download={`TILLVORA-User-Guide-${lang === "si" ? "Sinhala" : "English"}.pdf`}>{T("Download as PDF", "PDF එක බාගන්න")}</a></nav><div>{secs.map((s, i) => <section key={s.h} id={`g${i}`}><h2>{s.h}</h2><Section lines={s.lines} /></section>)}</div></div></>;
};
