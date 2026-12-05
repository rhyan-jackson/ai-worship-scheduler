import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, useToast } from "../components/ui";

type DraftState = {
  dirty: boolean;
  discard?: () => void;
  save?: () => Promise<boolean>;
};

type GuardValue = {
  dirty: boolean;
  setDraft: (state: DraftState) => void;
  guardNavigation: (action: () => void) => void;
};

const GuardContext = createContext<GuardValue | null>(null);

export function DraftGuardProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DraftState>({ dirty: false });
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!state.dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [state.dirty]);

  const setDraft = useCallback((next: DraftState) => setState(next), []);

  const guardNavigation = useCallback(
    (action: () => void) => {
      if (!state.dirty) {
        action();
        return;
      }
      pending.current = action;
      setOpen(true);
    },
    [state.dirty],
  );

  const value = useMemo(
    () => ({ dirty: state.dirty, setDraft, guardNavigation }),
    [state.dirty, setDraft, guardNavigation],
  );

  const leave = () => {
    const action = pending.current;
    pending.current = null;
    setOpen(false);
    setState({ dirty: false });
    state.discard?.();
    action?.();
  };

  const saveAndLeave = async () => {
    if (!state.save) {
      leave();
      return;
    }
    setSaving(true);
    const ok = await state.save();
    setSaving(false);
    if (ok) {
      leave();
      return;
    }
    toast.push({
      title: "Período incompleto",
      description: "Revise os campos com erro antes de salvar e sair.",
      tone: "error",
    });
  };

  return (
    <GuardContext.Provider value={value}>
      {children}
      <AlertDialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            pending.current = null;
            setOpen(false);
          }
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/65" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[8px] border border-line bg-surface p-5 shadow-2xl">
            <AlertDialog.Title className="text-[15px] font-semibold">
              Sair sem salvar o período?
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-[14.5px] text-muted">
              Há alterações no período que ainda não foram gravadas. Se sair agora, elas são
              descartadas.
            </AlertDialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="ghost">Ficar</Button>
              </AlertDialog.Cancel>
              <Button variant="danger" onClick={leave}>
                Sair sem salvar
              </Button>
              {state.save ? (
                <Button variant="primary" onClick={saveAndLeave} disabled={saving}>
                  {saving ? "Salvando…" : "Salvar e sair"}
                </Button>
              ) : null}
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </GuardContext.Provider>
  );
}

export function useDraftGuard() {
  const context = useContext(GuardContext);
  if (!context) throw new Error("useDraftGuard precisa do DraftGuardProvider");
  return context;
}
