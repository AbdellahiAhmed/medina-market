import { AlertCircleIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, StarIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { dateCourte, decimal, dt, STATUTS, type Commande, type ProduitResume, type Statut } from "@/lib/api";

export function TitrePage({ titre, description, action }: { titre: string; description?: string; action?: ReactNode }) {
    return (
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1.5">
                <h1 className="text-4xl leading-tight sm:text-5xl">{titre}</h1>
                {description && <p className="text-muted-foreground">{description}</p>}
            </div>
            {action}
        </div>
    );
}

export function Prix({ produit, grand = false }: { produit: Pick<ProduitResume, "prix" | "prix_actuel">; grand?: boolean }) {
    const remise = produit.prix_actuel < produit.prix;
    return (
        <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
            <span className={cn("font-semibold tabular-nums", grand ? "text-3xl tracking-tight" : "text-lg")}>{dt(produit.prix_actuel)}</span>
            {remise && <span className="text-sm text-muted-foreground line-through">{dt(produit.prix)}</span>}
        </span>
    );
}

const TONS = {
    neutre: "bg-muted text-foreground",
    contour: "bg-background text-foreground ring-1 ring-foreground ring-inset",
    inverse: "bg-foreground text-background",
    gris_fonce: "bg-secondary text-secondary-foreground",
    gris: "bg-muted text-muted-foreground",
} as const;

export function Pastille({ ton, children }: { ton: keyof typeof TONS; children: ReactNode }) {
    return <Badge variant="secondary" className={cn("border-0 font-medium", TONS[ton])}>{children}</Badge>;
}

export function EtatStock({ stock }: { stock: number }) {
    if (stock <= 0) return <Pastille ton="inverse">Épuisé</Pastille>;
    if (stock < 5) return <Pastille ton="contour">Plus que {stock}</Pastille>;
    return <Pastille ton="neutre">Disponible</Pastille>;
}

export function PastillePromo({ produit }: { produit: ProduitResume }) {
    if (!produit.promotion || produit.prix_actuel >= produit.prix) return null;
    return <Pastille ton="inverse">−{produit.promotion.pourcentage} %</Pastille>;
}

export function Note({ evaluation }: { evaluation?: ProduitResume["evaluation"] }) {
    if (!evaluation?.nb_avis || evaluation.moyenne == null) return <span className="text-sm text-muted-foreground">Pas encore d'avis</span>;
    return (
        <span className="inline-flex items-center gap-1 text-sm">
            <StarIcon className="size-3.5 fill-foreground text-foreground" aria-hidden />
            <span className="font-medium">{decimal(evaluation.moyenne)}</span>
            <span className="text-muted-foreground">({evaluation.nb_avis} avis)</span>
        </span>
    );
}

export function Etoiles({ note }: { note: number }) {
    return (
        <span className="inline-flex" role="img" aria-label={`${note} sur 5`}>
            {Array.from({ length: 5 }, (_, i) => (
                <StarIcon key={i} className={cn("size-4", i < Math.round(note) ? "fill-foreground text-foreground" : "text-border")} aria-hidden />
            ))}
        </span>
    );
}

const TON_STATUT: Record<Statut, keyof typeof TONS> = {
    en_attente: "contour", payee: "gris_fonce", expediee: "gris_fonce", livree: "neutre", annulee: "inverse", retournee: "inverse",
};

export function BadgeStatut({ statut }: { statut: Statut }) {
    return <Pastille ton={TON_STATUT[statut]}>{STATUTS[statut]}</Pastille>;
}

const ETAPES: Statut[] = ["en_attente", "payee", "expediee", "livree"];

// Suivi par étapes construit depuis historique_statuts.
export function SuiviCommande({ commande }: { commande: Commande }) {
    const historique = commande.historique_statuts ?? [];
    const dates = Object.fromEntries(historique.map((e) => [e.statut, e.date])) as Partial<Record<Statut, string>>;
    const arret = commande.statut === "annulee" || commande.statut === "retournee" ? commande.statut : null;
    const etapes: Statut[] = arret ? [...ETAPES.filter((s) => dates[s]), arret] : ETAPES;

    return (
        <ol className="grid grid-cols-2 gap-y-4 sm:flex sm:gap-0" aria-label="Suivi de la commande">
            {etapes.map((statut, i) => {
                const fait = Boolean(dates[statut]);
                const estArret = statut === arret;
                const derniere = i === etapes.length - 1;
                return (
                    <li key={statut} className="relative flex-1 pr-4">
                        <div className="flex items-center">
                            <span
                                className={cn(
                                    "z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                                    estArret ? "border-foreground bg-foreground text-background"
                                        : fait ? "border-primary bg-primary text-primary-foreground"
                                            : "border-border bg-card",
                                )}
                            >
                                {estArret ? <XIcon className="size-3.5" /> : fait ? <CheckIcon className="size-3.5" /> : null}
                            </span>
                            {!derniere && <span className={cn("hidden h-0.5 flex-1 sm:block", fait && dates[etapes[i + 1]] ? "bg-primary" : "bg-border")} />}
                        </div>
                        <p className={cn("mt-2 text-sm font-medium", estArret ? "text-foreground" : !fait && "text-muted-foreground")}>{STATUTS[statut]}</p>
                        <p className="text-xs text-muted-foreground">{dates[statut] ? dateCourte(dates[statut]!) : "À venir"}</p>
                    </li>
                );
            })}
        </ol>
    );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
    if (pages <= 1) return null;
    return (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
            <Button variant="outline" size="lg" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                <ChevronLeftIcon data-icon="inline-start" /> Précédente
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">Page {page} sur {pages}</span>
            <Button variant="outline" size="lg" disabled={page >= pages} onClick={() => onPage(page + 1)}>
                Suivante <ChevronRightIcon data-icon="inline-end" />
            </Button>
        </nav>
    );
}

export function ErreurAlerte({ erreur, titre = "Impossible de charger les données" }: { erreur: unknown; titre?: string }) {
    return (
        <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{titre}</AlertTitle>
            <AlertDescription>{erreur instanceof Error ? erreur.message : "Erreur inattendue"}</AlertDescription>
        </Alert>
    );
}

export function Vide({ children, action }: { children: ReactNode; action?: ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed px-6 py-14 text-center text-muted-foreground">
            <div>{children}</div>
            {action}
        </div>
    );
}
