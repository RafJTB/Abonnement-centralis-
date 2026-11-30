import { useEffect, useMemo, useState } from 'react';
import type { Subscription } from './domain/model';
import { requestPersistentStorage } from './db/db';
import type { SubscriptionInput } from './db/repository';
import { sampleSubscriptions } from './demo/sampleData';
import { Agenda } from './features/agenda/Agenda';
import { AlertsSheet } from './features/dashboard/AlertsSheet';
import { exportCalendar } from './features/settings/calendarExport';
import { presetListCategory } from './features/subscriptions/SubscriptionList';
import { computeAlerts } from './domain/alerts';
import { Dashboard } from './features/dashboard/Dashboard';
import { Settings } from './features/settings/Settings';
import { SubscriptionDetail } from './features/subscriptions/SubscriptionDetail';
import { SubscriptionForm } from './features/subscriptions/SubscriptionForm';
import { SubscriptionList } from './features/subscriptions/SubscriptionList';
import { repo, useAppData, useToday } from './hooks/useData';
import { useHoverGlow } from './hooks/useHoverGlow';
import { useRoute } from './hooks/useRoute';
import { useTheme } from './hooks/useTheme';
import { usePwaUpdate } from './hooks/usePwa';
import { onSignedIn, useAutoSync } from './sync/controller';
import { bootRedirect } from './sync/boot';
import { contentKey } from './sync/merge';
import { TabBar } from './ui/TabBar';
import { formatEuros } from './domain/money';
import { TopBar } from './ui/TopBar';
import { Sheet } from './ui/Sheet';
import { AssistantPanel } from './features/assistant/AssistantPanel';
import { QuickAnalysis } from './features/assistant/QuickAnalysis';
import { ask as askAssistant } from './assistant/conversation';
import { useFirstName, useMediaQuery, useOnline } from './hooks/usePrefs';
import { ToastProvider, useToast } from './ui/Toast';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import { Groceries } from './features/groceries/Groceries';
import { ReceiptSheet, type ReceiptSheetMode } from './features/groceries/ReceiptSheet';
import type { ReceiptInput } from './receipts/model';

function Shell() {
  const { subs, categories, settings, loaded } = useAppData();
  const today = useToday();
  const [route, go] = useRoute();
  const toast = useToast();
  useTheme(settings.theme, loaded);
  useHoverGlow();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [receiptMode, setReceiptMode] = useState<ReceiptSheetMode | null>(null);
  const receipts = useLiveQuery(() => db.receipts.toArray(), []) ?? [];
  const storeNames = useMemo(() => [...new Set(receipts.map((r) => r.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [receipts]);
  // Panneau « Analyse rapide + Assistant » : à droite dès 1024 px, sous la page sur tablette,
  // en panneau qui monte du bas sur téléphone (mêmes seuils que le Transcripteur)
  const docked = useMediaQuery('(min-width: 761px)');
  const beside = useMediaQuery('(min-width: 1024px)');
  // Accueil calé sur la hauteur de l'écran : seule la liste des prélèvements défile
  const fit = useMediaQuery('(min-width: 1280px) and (min-height: 700px)');
  const firstName = useFirstName();
  const online = useOnline();
  const pwa = usePwaUpdate();

  // Synchronisation : déclenchée 2,5 s après toute modification locale
  useAutoSync(
    useMemo(
      () =>
        contentKey({
          app: 'abonnements-sync',
          schema: 1,
          updatedAt: '',
          subscriptions: subs,
          categories,
          receipts,
          tombstones: [],
          alerts: { ...settings.alerts, updatedAt: settings.alertsUpdatedAt ?? '' },
        }),
      [subs, categories, receipts, settings],
    ),
  );

  // Retour de la connexion Google
  useEffect(() => {
    const r = bootRedirect;
    if (r.kind === 'signed-in') {
      onSignedIn();
      if (!r.silent) toast({ message: 'Connecté à Google : synchronisation activée' });
    } else if (r.kind === 'error') {
      toast({ message: r.message, tone: 'error', duration: 7000 });
    }
    bootRedirect.kind = 'none';
  }, []);

  useEffect(() => {
    if (pwa.needRefresh) {
      toast({ message: 'Nouvelle version disponible', actionLabel: 'Mettre à jour', onAction: pwa.apply, duration: 10 * 60_000 });
    } else if (pwa.offlineReady) {
      toast({ message: 'L’appli fonctionne maintenant hors ligne', duration: 4000 });
      pwa.dismiss();
    }
  }, [pwa.needRefresh, pwa.offlineReady]); 

  // Raccourci « Ajouter » de l'icône installée (#/ajouter)
  useEffect(() => {
    if (window.location.hash === '#/ajouter') {
      go('accueil');
      setEditingId(null);
      setFormOpen(true);
    }
  }, [go]);
  const alerts = useMemo(() => computeAlerts(subs, today, settings.alerts), [subs, today, settings.alerts]);

  const doExportCalendar = async () => {
    try {
      const n = await exportCalendar(subs, categories, settings, today);
      toast({ message: n ? 'Calendrier exporté : ouvre le fichier pour l’ajouter' : 'Aucun prélèvement à exporter' });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast({ message: 'Export impossible', tone: 'error' });
    }
  };

  const byId = useMemo(() => new Map(subs.map((s) => [s.id, s])), [subs]);
  const editing = editingId ? byId.get(editingId) : undefined;
  const detail = detailId ? byId.get(detailId) : undefined;
  const paymentLabels = useMemo(
    () => [...new Set(subs.map((s) => s.paymentLabel).filter((x): x is string => !!x))].sort(),
    [subs],
  );

  // Première écriture : on demande au navigateur de protéger les données
  const hasData = subs.length > 0;
  useEffect(() => {
    if (hasData) void requestPersistentStorage();
  }, [hasData]);

  const openAdd = () => {
    setEditingId(null);
    setFormOpen(true);
  };

  const saveReceipt = async (input: ReceiptInput, id?: string) => {
    if (id) {
      await repo.updateReceipt(id, input);
      toast({ message: 'Ticket modifié' });
    } else {
      await repo.addReceipt(input);
      toast({ message: `Ticket enregistré : ${formatEuros(input.totalCents)}` });
    }
    setReceiptMode(null);
  };

  const deleteReceipt = async (id: string) => {
    setReceiptMode(null);
    const removed = await repo.deleteReceipt(id);
    if (removed) toast({ message: 'Ticket supprimé', actionLabel: 'Annuler', onAction: () => void repo.restoreReceipt(removed) });
  };

  const submit = async (input: SubscriptionInput) => {
    if (editing) {
      await repo.updateSubscription(editing.id, input);
      toast({ message: 'Modifications enregistrées' });
    } else {
      const s = await repo.addSubscription(input);
      toast({ message: `${s.name} ajouté` });
    }
    setFormOpen(false);
  };

  const withUndo = async (label: string, before: Subscription, action: () => Promise<unknown>) => {
    await action();
    toast({ message: label, actionLabel: 'Annuler', onAction: () => void repo.restoreSubscription(before) });
  };

  const loadSample = async () => {
    await repo.applyImport({ categories: [], subscriptions: sampleSubscriptions(today), issues: [] }, 'merge');
    toast({ message: 'Exemples ajoutés. Tu pourras les retirer dans les réglages.', duration: 6000 });
  };

  if (!loaded) {
    return (
      <div className="app">
        <Backdrop />
        <main className="main" aria-busy="true">
          <div className="view">
            <div className="sk sk-title" />
            <div className="sk sk-hero" />
            <div className="tiles">
              <div className="sk sk-tile" />
              <div className="sk sk-tile" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  const pickCategory = (id: string) => {
    presetListCategory(id);
    go('abonnements');
  };

  const openAssistant = (question?: string) => {
    if (!docked) setAssistantOpen(true);
    if (question) void askAssistant(question, { subs, categories, today });
    // Sur tablette, l'assistant est sous la page : on y descend
    if (docked && !beside) document.querySelector('.side .assistant')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => document.getElementById('assistant-input')?.focus({ preventScroll: docked && !beside }), docked ? 300 : 400);
  };

  const assistant = (
    <AssistantPanel
      subs={subs}
      categories={categories}
      today={today}
      onOpenSub={(id) => {
        setAssistantOpen(false);
        setDetailId(id);
      }}
      onNavigate={(r) => {
        setAssistantOpen(false);
        go(r);
      }}
      onSettings={() => {
        setAssistantOpen(false);
        go('reglages');
        window.setTimeout(() => document.getElementById('s-ai')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
      }}
    />
  );

  return (
    <div className="app">
      <Backdrop />
      <TabBar route={route} onNavigate={go} onAdd={route === 'courses' ? () => setReceiptMode({ kind: 'scan' }) : openAdd} />
      <div className="workspace">
      <TopBar
        subs={subs}
        categories={categories}
        alertCount={alerts.length}
        assistantDocked={docked}
        onOpenSub={setDetailId}
        onOpenAlerts={() => setAlertsOpen(true)}
        onOpenAssistant={() => openAssistant()}
        onSettings={() => go('reglages')}
      />
      <div className="workspace-body">
      <main className={`main ${route === 'accueil' ? 'is-home' : ''}`} key={route}>
        {!online && (
          <p className="offline-chip phone-only" role="status">
            Hors ligne : tes données restent disponibles
          </p>
        )}
        {route === 'accueil' && (
          <Dashboard
            subs={subs}
            categories={categories}
            settings={settings}
            today={today}
            firstName={firstName}
            sidePanel={docked}
            fit={fit}
            onAdd={openAdd}
            onOpen={setDetailId}
            onSeeAgenda={() => go('agenda')}
            onSeeList={() => go('abonnements')}
            onLoadSample={() => void loadSample()}
            onOpenAlerts={() => setAlertsOpen(true)}
            onOpenAssistant={openAssistant}
            onPickCategory={pickCategory}
          />
        )}
        {route === 'abonnements' && (
          <SubscriptionList subs={subs} categories={categories} today={today} onOpen={setDetailId} onAdd={openAdd} />
        )}
        {route === 'agenda' && <Agenda subs={subs} categories={categories} today={today} onOpen={setDetailId} />}
        {route === 'courses' && (
          <Groceries
            receipts={receipts}
            today={today}
            onScan={() => setReceiptMode({ kind: 'scan' })}
            onManual={() => setReceiptMode({ kind: 'manual' })}
            onOpen={(r) => setReceiptMode({ kind: 'edit', receipt: r })}
          />
        )}
        {route === 'reglages' && (
          <Settings subs={subs} categories={categories} settings={settings} today={today} onExportCalendar={() => void doExportCalendar()} />
        )}
      </main>
      {docked && (
        <aside className="side" aria-label="Analyse et assistant">
          <QuickAnalysis subs={subs} categories={categories} onPick={pickCategory} />
          {assistant}
        </aside>
      )}
      </div>
      </div>

      {!docked && (
        <Sheet open={assistantOpen} onClose={() => setAssistantOpen(false)} title="Assistant" hideTitle variant="drawer">
          {assistant}
        </Sheet>
      )}

      <AlertsSheet
        open={alertsOpen}
        alerts={alerts}
        today={today}
        delays={settings.alerts}
        onClose={() => setAlertsOpen(false)}
        onOpenSub={(id) => {
          setAlertsOpen(false);
          setDetailId(id);
        }}
        onExportCalendar={() => void doExportCalendar()}
        onSettings={() => {
          setAlertsOpen(false);
          go('reglages');
        }}
      />

      <SubscriptionDetail
        sub={detail}
        category={detail ? categories.find((c) => c.id === detail.categoryId) : undefined}
        today={today}
        onClose={() => setDetailId(null)}
        onEdit={() => {
          setEditingId(detailId);
          setDetailId(null);
          setFormOpen(true);
        }}
        onPause={() => detail && void withUndo(`${detail.name} mis en pause`, detail, () => repo.pauseSubscription(detail.id, today))}
        onResume={() => detail && void withUndo(`${detail.name} réactivé`, detail, () => repo.resumeSubscription(detail.id))}
        onCancel={() => detail && void withUndo(`${detail.name} marqué résilié`, detail, () => repo.cancelSubscription(detail.id, today))}
        onDelete={() => {
          if (!detail) return;
          setDetailId(null);
          void withUndo(`${detail.name} supprimé`, detail, () => repo.deleteSubscription(detail.id));
        }}
      />

      <ReceiptSheet
        mode={receiptMode}
        today={today}
        stores={storeNames}
        onClose={() => setReceiptMode(null)}
        onSave={saveReceipt}
        onDelete={(id) => void deleteReceipt(id)}
      />

      <SubscriptionForm
        open={formOpen}
        editing={editing}
        categories={categories}
        paymentLabels={paymentLabels}
        today={today}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
      />
    </div>
  );
}

/** Fond « photo floutée » : aurore de couleurs sous un voile. */
function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="aurora">
        <span className="a1" />
        <span className="a2" />
        <span className="a3" />
        <span className="a4" />
      </div>
      <div className="veil" />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}
