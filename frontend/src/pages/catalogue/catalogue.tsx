// Page d'accueil, / : le catalogue.
// Données : GET /api/meta (catégories, tags) et GET /api/produits (liste filtrée).
// Backend : routes/catalogue.py, requêtes dans requetes/catalogue.py (R1, R3, R8, A1).

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckIcon, SearchIcon, XIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { EtatStock, ErreurAlerte, Note, Pagination, PastillePromo, Prix, Vide } from "@/components/commun";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SansImage } from "@/components/sans-image";
import { api, entier, versParams, type Meta, type Page, type ProduitResume } from "@/lib/api";
import { cn } from "@/lib/utils";

const TOUS = "tous";

export function PageCatalogue() {
    // Les filtres sont gardés dans l'adresse de la page, par exemple /?q=kilim&categorie=Artisanat.
    // On peut donc partager le lien, et le bouton « retour » du navigateur fonctionne.
    const [params, setParams] = useSearchParams();
    const filtres = {
        q: params.get("q") ?? "",
        categorie: params.get("categorie") ?? "",
        tag: params.get("tag") ?? "",
        prixMin: params.get("prixMin") ?? "",
        prixMax: params.get("prixMax") ?? "",
        enStock: params.get("enStock") === "true",
        tri: params.get("tri") ?? "",
        page: Number(params.get("page")) || 1,
    };
    // Le texte tapé dans la barre de recherche (pas encore envoyé).
    const [recherche, setRecherche] = useState(filtres.q);

    // Change un ou plusieurs filtres dans l'adresse et revient à la page 1.
    // Exemple : changer({ categorie: "Mode" }) donne /?categorie=Mode
    function changer(nouveaux: Partial<Record<keyof typeof filtres, string | boolean | number>>) {
        setParams(versParams({ ...filtres, page: 1, ...nouveaux }));
    }

    function effacer() {
        setRecherche("");
        setParams({});
    }

    // Recherche par nom de produit, quand on clique sur « Rechercher » (ou Entrée) :
    // 1. le texte tapé devient ?q=... dans l'adresse ;
    // 2. la liste se recharge avec GET /api/produits?q=... ;
    // 3. le backend cherche les produits dont le nom contient ce texte (R8, requetes/catalogue.py).
    function rechercher(e: FormEvent) {
        e.preventDefault(); // le formulaire ne recharge pas la page
        changer({ q: recherche.trim() });
    }

    // Catégories (avec leur nombre de produits) et tags, pour les filtres.
    const meta = useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("/meta"), staleTime: 10 * 60 * 1000 });

    // Les produits : relancé automatiquement à chaque changement de filtres.
    const liste = useQuery({
        queryKey: ["produits", filtres],
        queryFn: () => api<Page<ProduitResume>>(`/produits?${versParams({ ...filtres, limite: 12 })}`),
        placeholderData: keepPreviousData,
    });
    const actifs = Boolean(filtres.q || filtres.categorie || filtres.tag || filtres.prixMin || filtres.prixMax || filtres.enStock);

    return (
        <div className="space-y-10">
            <section>
                <div className="max-w-2xl space-y-6">
                    <h1 className="text-4xl leading-[1.08] sm:text-5xl lg:text-6xl">Du souk à votre porte.</h1>
                    <p className="max-w-lg text-lg text-muted-foreground">
                        Kilims de Kairouan, huile d'olive du Sahel, céramique de Nabeul : des boutiques de toute la Tunisie, livrées chez vous.
                    </p>
                    <form onSubmit={rechercher} role="search" className="flex max-w-xl gap-2">
                        <div className="relative flex-1">
                            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                            <Input value={recherche} onChange={(e) => setRecherche(e.target.value)} type="search"
                                placeholder="Nom du produit : kilim, huile d'olive…" aria-label="Rechercher un produit par son nom"
                                className="h-12 bg-card pl-10 text-base" />
                        </div>
                        <Button type="submit" className="h-12 px-6 text-base">Rechercher</Button>
                    </form>
                </div>
            </section>

            <section aria-labelledby="titre-categories" className="space-y-4">
                <h2 id="titre-categories" className="text-2xl">Catégories</h2>
                <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
                    {meta.isPending
                        ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20 w-36 shrink-0 sm:w-auto" />)
                        : meta.data?.categories.map((c) => {
                            const choisie = filtres.categorie === c.nom;
                            return (
                                <button key={c.nom} type="button" aria-pressed={choisie}
                                    onClick={() => changer({ categorie: choisie ? "" : c.nom })}
                                    className={cn(
                                        "w-36 shrink-0 snap-start rounded-md border bg-card text-left transition-colors sm:w-auto",
                                        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                        choisie ? "border-primary bg-primary text-primary-foreground" : "hover:border-foreground",
                                    )}>
                                    <span className="flex items-start justify-between gap-2 px-3 py-3">
                                        <span>
                                            <span className="block font-medium">{c.nom}</span>
                                            <span className={cn("text-xs", choisie ? "text-primary-foreground/70" : "text-muted-foreground")}>{entier(c.produits)} produits</span>
                                        </span>
                                        {choisie && <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />}
                                    </span>
                                </button>
                            );
                        })}
                </div>
            </section>

            <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
                <aside aria-label="Filtres" className="grid h-fit grid-cols-2 gap-4 rounded-md border bg-card p-4 lg:sticky lg:top-6 lg:grid-cols-1 lg:gap-5 lg:p-5">
                    <div className="col-span-2 space-y-1.5 lg:col-span-1">
                        <Label htmlFor="tri">Trier par</Label>
                        <Select value={filtres.tri || TOUS} onValueChange={(v) => changer({ tri: v === TOUS ? "" : v })}>
                            <SelectTrigger id="tri" className="h-10 w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={TOUS}>Prix croissant</SelectItem>
                                <SelectItem value="prix_desc">Prix décroissant</SelectItem>
                                <SelectItem value="note">Mieux notés</SelectItem>
                                <SelectItem value="recent">Nouveautés</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <fieldset className="col-span-2 lg:col-span-1">
                        <legend className="mb-1.5 text-sm font-medium">Prix (DT)</legend>
                        <div className="grid grid-cols-2 gap-2">
                            {(["prixMin", "prixMax"] as const).map((cle) => (
                                <Input key={cle + filtres[cle]} id={cle} type="number" min={0} step="any" inputMode="decimal"
                                    placeholder={cle === "prixMin" ? "Min." : "Max."} aria-label={cle === "prixMin" ? "Prix minimum" : "Prix maximum"}
                                    defaultValue={filtres[cle]} className="h-10"
                                    onBlur={(e) => e.target.value !== filtres[cle] && changer({ [cle]: e.target.value })}
                                    onKeyDown={(e) => e.key === "Enter" && changer({ [cle]: e.currentTarget.value })} />
                            ))}
                        </div>
                    </fieldset>
                    <div className="col-span-2 space-y-1.5 lg:col-span-1">
                        <Label htmlFor="tag">Tag</Label>
                        <Select value={filtres.tag || TOUS} onValueChange={(v) => changer({ tag: v === TOUS ? "" : v })}>
                            <SelectTrigger id="tag" className="h-10 w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={TOUS}>Tous les tags</SelectItem>
                                {meta.data?.tags.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <Label className="col-span-2 flex items-center gap-2 font-normal lg:col-span-1">
                        <Checkbox checked={filtres.enStock} onCheckedChange={(v) => changer({ enStock: v === true })} />
                        Disponibles uniquement
                    </Label>
                    {actifs && (
                        <Button variant="outline" className="col-span-2 lg:col-span-1" onClick={effacer}>
                            <XIcon data-icon="inline-start" /> Effacer les filtres
                        </Button>
                    )}
                </aside>

                <section aria-live="polite" aria-busy={liste.isFetching} aria-label="Produits">
                    {liste.isError ? <ErreurAlerte erreur={liste.error} /> : liste.isPending ? (
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-48" />)}
                        </div>
                    ) : liste.data.total === 0 ? (
                        <Vide action={<Button variant="outline" onClick={effacer}>Effacer les filtres</Button>}>
                            {filtres.q ? `Aucun produit ne correspond à « ${filtres.q} » avec ces filtres.` : "Aucun produit ne correspond à ces filtres."}
                        </Vide>
                    ) : (
                        <>
                            <p className="mb-4 text-muted-foreground">
                                <span className="font-semibold text-foreground">{entier(liste.data.total)} produit{liste.data.total > 1 ? "s" : ""}</span>
                                {filtres.q && ` pour « ${filtres.q} »`}{filtres.categorie && ` en ${filtres.categorie}`}
                            </p>
                            <div className={cn("grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3", liste.isPlaceholderData && "opacity-60")}>
                                {liste.data.produits?.map((p) => <CarteProduit key={p._id} produit={p} />)}
                            </div>
                            <Pagination page={liste.data.page} pages={liste.data.pages}
                                onPage={(page) => { changer({ ...filtres, page }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}

function CarteProduit({ produit }: { produit: ProduitResume }) {
    const promo = produit.promotion && produit.prix_actuel < produit.prix;
    return (
        <Link to={`/produits/${produit._id}`}
            className="group flex flex-col overflow-hidden rounded-md border bg-card transition-colors hover:border-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <SansImage className="aspect-3/2 border-b" />
            <span className="flex flex-1 flex-col gap-3 p-5">
            <span className="text-sm text-muted-foreground">{produit.sous_categorie || produit.categorie}</span>
            <span className="font-medium leading-snug group-hover:underline group-hover:underline-offset-4">{produit.nom}</span>
            <Note evaluation={produit.evaluation} />
            <span className="mt-auto flex items-end justify-between gap-2 border-t pt-3">
                <Prix produit={produit} />
                {promo ? <PastillePromo produit={produit} /> : <EtatStock stock={produit.stock} />}
            </span>
            </span>
        </Link>
    );
}
