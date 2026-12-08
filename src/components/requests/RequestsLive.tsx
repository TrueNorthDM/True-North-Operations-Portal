'use client'

/** Requests on the live pages: the screens over requests/actions.ts and approvals/actions.ts. */

import { askCancelTimeOff, askExtraHours, askTimeOff, cancelTimeOff, markRmbPaid, withdrawReimbursement } from '@/app/(app)/requests/actions'
import { getPayDoc } from '@/app/(app)/clocky-hours/documents/actions'
import type { TimeOffPage } from '@/lib/timeclock/time-off-data'
import type { ExtraPage, ReimbursementsPage, RmbDocPage } from '@/lib/timeclock/requests-data'
import { TimeOffView } from './TimeOffView'
import { ReimbursementsView, sendReimbursement } from './ReimbursementsView'
import { RmbDocView } from './RmbDocView'
import type { DocFilter } from './RmbDocsList'
import { ExtraHoursView } from './ExtraHoursView'
import { AdvancesView } from './AdvancesView'
import { BonusesView } from './BonusesView'
import { editBonus, recordBonus, removeBonus } from '@/app/(app)/requests/bonuses/actions'
import type { BonusesPage } from '@/lib/timeclock/bonuses-data'
import { askAdvance, recordAdvance } from '@/app/(app)/requests/advances/actions'
import type { AdvancesPage } from '@/lib/timeclock/advances-data'

export function TimeOffLive({ data }: { data: TimeOffPage }) {
  return <TimeOffView data={data} api={{ askTimeOff, cancelTimeOff, askCancelTimeOff }} />
}

export function ReimbursementsLive({ data, documents, everyone = false }: { data: ReimbursementsPage; documents?: { st?: DocFilter }; everyone?: boolean }) {
  return <ReimbursementsView data={data} send={sendReimbursement} markRmbPaid={markRmbPaid} withdraw={withdrawReimbursement} initial={documents ? { tab: 'docs', st: documents.st } : everyone ? { tab: 'all' } : undefined} />
}

export function RmbDocLive({ d }: { d: RmbDocPage }) {
  return <RmbDocView d={d} api={{ getPayDoc: i => getPayDoc(i), markRmbPaid }} />
}

export function ExtraHoursLive({ data, ask = false }: { data: ExtraPage; ask?: boolean }) {
  return <ExtraHoursView data={data} api={{ askExtraHours }} initial={ask ? { form: true } : undefined} />
}

export function AdvancesLive({ data }: { data: AdvancesPage }) {
  return <AdvancesView data={data} api={{ askAdvance, recordAdvance }} />
}

export function BonusesLive({ data }: { data: BonusesPage }) {
  return <BonusesView data={data} api={{ recordBonus, editBonus, removeBonus }} />
}
