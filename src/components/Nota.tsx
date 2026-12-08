/* eslint-disable @next/next/no-img-element -- a plain <img> so html-to-image can copy the logo into the PNG */
import BranchTag from './BranchTag'
import { MAPS_LINK } from '@/lib/branch'

// The receipt that staff send to customers as a picture on WhatsApp.
// Same look as the app: white card, black text, the pastel-blue branch tag,
// and red only for discounts and package notes. Kept compact so a typical
// receipt fits a phone screen (about 9:16) without scrolling.

const RED = '#D92D20'
export const NOTA_BACKGROUND = '#F4F4F5'

export interface NotaItem {
  name: string
  detail?: string
  // a red line under the name, e.g. "Paket · sisa 2 dari 3 sesi"
  tag?: string
  price: number
}

export interface NotaLine {
  label: string
  amount: number
}

export interface NotaProps {
  id: string
  title: string
  refCode: string
  info: { label: string; value: string }[]
  itemsLabel: string
  items: NotaItem[]
  // the subtotal and the discount or package deduction, when the total differs from the items
  subtotal?: number
  adjustment?: NotaLine
  total: number
  // the deposit already paid; adds a "Sisa bayar" line
  deposit?: number
  note?: string
}

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function signed(n: number) {
  return n < 0 ? `−${rupiah(-n)}` : `+${rupiah(n)}`
}

const label = 'text-[10px] font-bold tracking-[0.12em] text-zinc-400 uppercase'

export default function Nota(p: NotaProps) {
  return (
    <div id={p.id} className="mx-auto w-full max-w-[360px] p-2.5" style={{ background: NOTA_BACKGROUND }}>
      <div className="bg-white rounded-[22px] px-5 pt-5 pb-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)] text-zinc-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <img src="/brand/logo-black.png" alt="Loome Laser Hair Removal" width={87} height={28} className="h-7 w-auto" />
          <BranchTag />
        </div>
        <div className="h-[3px] w-8 rounded-full mt-4" style={{ background: RED }} />
        <p className="text-[19px] font-extrabold tracking-tight leading-none mt-2.5">{p.title}</p>
        <p className="text-[11.5px] text-zinc-500 mt-1 tabular-nums">No. Nota {p.refCode}</p>

        {/* Customer and date */}
        <div className="mt-3.5 rounded-xl bg-zinc-50 px-3.5 py-2.5 grid grid-cols-2 gap-y-2 gap-x-3 text-[12.5px]">
          {p.info.map(r => (
            <div key={r.label} className="min-w-0">
              <p className={label}>{r.label}</p>
              <p className="font-semibold break-words tabular-nums leading-snug">{r.value}</p>
            </div>
          ))}
        </div>

        {/* Items */}
        <p className={`${label} mt-3.5`}>{p.itemsLabel}</p>
        <div className="divide-y divide-zinc-100">
          {p.items.map((it, i) => (
            <div key={i} className="flex items-start justify-between gap-3 py-1.5 text-[13.5px] leading-snug">
              <div className="min-w-0">
                <p className="font-semibold break-words">{it.name}</p>
                {it.detail && <p className="text-[11.5px] text-zinc-500">{it.detail}</p>}
                {it.tag && <p className="text-[11.5px] font-semibold" style={{ color: RED }}>{it.tag}</p>}
              </div>
              <span className="tabular-nums whitespace-nowrap">{rupiah(it.price)}</span>
            </div>
          ))}
        </div>

        {/* Totals */}
        {p.subtotal !== undefined && p.adjustment && (
          <div className="mt-1 pt-2 border-t border-zinc-200 space-y-0.5 text-[12.5px]">
            <div className="flex justify-between text-zinc-500">
              <span>Subtotal</span>
              <span className="tabular-nums">{rupiah(p.subtotal)}</span>
            </div>
            <div className="flex justify-between font-semibold" style={{ color: p.adjustment.amount < 0 ? RED : undefined }}>
              <span>{p.adjustment.label}</span>
              <span className="tabular-nums">{signed(p.adjustment.amount)}</span>
            </div>
          </div>
        )}
        <div className={`${p.subtotal !== undefined && p.adjustment ? 'mt-2' : 'mt-1'} pt-2 border-t-2 border-zinc-900 flex items-center justify-between gap-3`}>
          <div>
            <p className="text-[13.5px] font-bold leading-tight">Total</p>
            {p.note && <p className="text-[11px] font-semibold leading-tight" style={{ color: RED }}>{p.note}</p>}
          </div>
          <span className="text-[22px] font-extrabold tracking-tight tabular-nums whitespace-nowrap">{rupiah(p.total)}</span>
        </div>
        {!!p.deposit && (
          <div className="mt-1 space-y-0.5 text-[12.5px]">
            <div className="flex justify-between text-zinc-500">
              <span>Uang muka (DP)</span>
              <span className="tabular-nums">{signed(-p.deposit)}</span>
            </div>
            <div className="flex justify-between text-[14px] font-bold">
              <span>Sisa pembayaran</span>
              <span className="tabular-nums">{rupiah(p.total - p.deposit)}</span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-3.5 pt-3 border-t border-dashed border-zinc-300 text-center">
          <p className="text-[12.5px] font-bold">Terima kasih atas kepercayaan Anda!</p>
          {MAPS_LINK && <p className="text-[10.5px] text-zinc-400 mt-0.5 break-all">{MAPS_LINK.replace(/\?.*$/, '')}</p>}
        </div>
      </div>
    </div>
  )
}
