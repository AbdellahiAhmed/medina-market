// Page d'un produit, /produits/<id> : la fiche, les avis, et le panneau pour commander.
// Données : GET /api/produits/<id>, GET /api/produits/<id>/avis, POST /api/commandes (bouton « Commander »).
// Backend : routes/catalogue.py et routes/commandes.py ; requêtes dans requetes/catalogue.py et requetes/commandes.py (U6, U4).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, BadgeCheckIcon, Loader2Icon, MapPinIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Etoiles, EtatStock, ErreurAlerte, Note, Pagination, Pastille, Prix } from "@/components/commun";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SansImage } from "@/components/sans-image";
import { api, dateCourte, dt, PAIEMENTS, type Avis, type Commande, type Produit } from "@/lib/api";
import { useUtilisateur } from "@/lib/auth";

const libelle = (cle: string) => cle.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
function valeurLisible(v: unknown): string {
    if (typeof v === "boolean") return v ? "Oui" : "Non";
    if (Array.isArray(v)) return v.join(", ");
    if (v && typeof v === "object") return Object.entries(v).map(([k, x]) => `${libelle(k)} : ${valeurLisible(x)}`).join(", ");
    return String(v);
}

export function PageProduit() {
    const { id = "" } = useParams();
    const produit = useQuery({ queryKey: ["produit", id], queryFn: () => api<Produit>(`/produits/${encodeURIComponent(id)}`) });

    if (produit.isPending) {
        return (
            <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
                <div className="space-y-4"><Skeleton className="h-6 w-40" /><Skeleton className="h-12 w-3/4" /><Skeleton className="h-40" /></div>
                <Skeleton className="h-96" />
            </div>
        );
    }
    if (produit.isError) {
        return (
            <div className="space-y-4">
                <Button asChild variant="link" className="px-0"><Link to="/"><ArrowLeftIcon /> Retour au catalogue</Link></Button>
                <ErreurAlerte erreur={produit.error} titre="Produit indisponible" />
            </div>
        );
    }

    const p = produit.data;
    const caracteristiques = Object.entries(p.caracteristiques ?? {});
    const promo = p.promotion && p.prix_actuel < p.prix;

    return (
        <div className="space-y-6">
            <Button asChild variant="link" className="h-auto px-0">
                <Link to={`/?categorie=${encodeURIComponent(p.categorie)}`}><ArrowLeftIcon data-icon="inline-start" /> {p.categorie}</Link>
            </Button>

            <div className="grid items-start gap-10 lg:grid-cols-[1fr_380px]">
                <article className="space-y-8">
                    <SansImage grand className="aspect-16/9 max-h-80 w-full rounded-md border" />
                    <header className="space-y-3 border-b pb-6">
                        <p className="flex items-center gap-3 text-sm text-muted-foreground">
                            {p.sous_categorie || p.categorie}<span className="text-xs">Réf. {p.sku}</span>
                        </p>
                        <h1 className="text-4xl leading-tight sm:text-5xl">{p.nom}</h1>
                        <Note evaluation={p.evaluation} />
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                            <Prix produit={p} grand />
                            {promo && <Pastille ton="inverse">−{p.promotion!.pourcentage} % jusqu'au {dateCourte(p.promotion!.date_fin!)}</Pastille>}
                            <EtatStock stock={p.stock} />
                        </div>
                    </header>

                    <section className="space-y-4">
                        <p className="max-w-prose text-lg leading-relaxed">{p.description}</p>
                        {p.vendeur && (
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                                Vendu par <span className="font-medium text-foreground">{p.vendeur.nom_boutique}</span>
                                {p.vendeur.adresse?.ville && <span className="inline-flex items-center gap-1"><MapPinIcon className="size-3.5" />{p.vendeur.adresse.ville}</span>}
                                {p.vendeur.certifie && <span className="inline-flex items-center gap-1 text-foreground"><BadgeCheckIcon className="size-4" />Vendeur certifié</span>}
                            </p>
                        )}
                        {p.tags && p.tags.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {p.tags.map((t) => (
                                    <Link key={t} to={`/?tag=${encodeURIComponent(t)}`} className="rounded-full border bg-card px-3 py-1 text-sm hover:border-primary hover:text-primary">{t}</Link>
                                ))}
                            </div>
                        )}
                    </section>

                    {caracteristiques.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="text-xl ">Caractéristiques</h2>
                            <dl className="grid grid-cols-[max-content_1fr] gap-x-8 gap-y-2.5">
                                {caracteristiques.map(([k, v]) => (
                                    <div key={k} className="contents">
                                        <dt className="text-muted-foreground">{libelle(k)}</dt>
                                        <dd className="font-medium">{valeurLisible(v)}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}

                    {p.variantes && p.variantes.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="text-xl">Tailles</h2>
                            <Table>
                                <TableHeader><TableRow><TableHead>Taille</TableHead><TableHead>Couleur</TableHead><TableHead className="text-right">En stock</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {p.variantes.map((v) => (
                                        <TableRow key={v.taille}>
                                            <TableCell className="font-medium">{v.taille}</TableCell>
                                            <TableCell>{v.couleur ?? "Non précisée"}</TableCell>
                                            <TableCell className="text-right tabular-nums">{v.stock}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </section>
                    )}

                    <SectionAvis produitId={p._id} />
                </article>

                <PanneauCommande produit={p} />
            </div>
        </div>
    );
}

function SectionAvis({ produitId }: { produitId: string }) {
    const [page, setPage] = useState(1);
    const avis = useQuery({
        queryKey: ["avis", produitId, page],
        queryFn: () => api<{ avis: Avis[]; total: number; page: number; pages: number }>(`/produits/${produitId}/avis?page=${page}&limite=5`),
        placeholderData: keepPreviousData,
    });
    return (
        <section className="space-y-2" aria-labelledby="titre-avis">
            <h2 id="titre-avis" className="text-xl">Avis clients {avis.data && avis.data.total > 0 && <span className="text-base font-normal text-muted-foreground">({avis.data.total})</span>}</h2>
            {avis.isPending ? <Skeleton className="h-32" /> : avis.isError ? <ErreurAlerte erreur={avis.error} /> : avis.data.total === 0 ? (
                <p className="text-muted-foreground">Personne n'a encore donné son avis sur ce produit.</p>
            ) : (
                <>
                    <div className="divide-y">
                        {avis.data.avis.map((a) => (
                            <article key={a._id} className="max-w-prose space-y-1.5 py-5">
                                <div className="flex flex-wrap items-center gap-2"><Etoiles note={a.note} /><h3 className="font-medium">{a.titre}</h3></div>
                                <p className="text-sm text-muted-foreground">
                                    {a.auteur ?? "Client"}, le {dateCourte(a.date)}
                                    {a.achat_verifie && <span className="ml-2 font-medium text-foreground">Achat vérifié</span>}
                                </p>
                                {a.commentaire && <p>{a.commentaire}</p>}
                                {a.reponse_vendeur && (
                                    <p className="mt-2 rounded-md bg-secondary px-4 py-2.5 text-sm">
                                        <span className="font-medium">Réponse du vendeur : </span>{a.reponse_vendeur.texte}
                                    </p>
                                )}
                            </article>
                        ))}
                    </div>
                    <Pagination page={avis.data.page} pages={avis.data.pages} onPage={setPage} />
                </>
            )}
        </section>
    );
}

function PanneauCommande({ produit }: { produit: Produit }) {
    const { utilisateur } = useUtilisateur();
    const location = useLocation();
    const naviguer = useNavigate();
    const client = useQueryClient();
    const variantes = produit.variantes ?? [];
    const [taille, setTaille] = useState("");
    const [quantite, setQuantite] = useState(1);
    const [paiement, setPaiement] = useState("carte_bancaire");
    const disponible = produit.actif && produit.stock > 0;

    const commande = useMutation({
        mutationFn: () => api<Commande>("/commandes", {
            methode: "POST",
            corps: { mode_paiement: paiement, lignes: [{ produit_id: produit._id, quantite, ...(taille && { taille }) }] },
        }),
        onSuccess: (c) => {
            client.invalidateQueries({ queryKey: ["produit", produit._id] });
            client.invalidateQueries({ queryKey: ["mes-commandes"] });
            toast.success(`Commande ${c.numero} passée`, {
                description: `Total ${dt(c.montant_total)}${c.frais_livraison ? `, livraison ${dt(c.frais_livraison)} comprise` : ", livraison offerte"}.`,
                action: { label: "Suivre", onClick: () => naviguer("/compte/commandes") },
            });
        },
    });

    const envoyer = (e: FormEvent) => {
        e.preventDefault();
        commande.mutate();
    };

    return (
        <aside className="sticky top-6 overflow-hidden rounded-md border bg-card">
            <div className="p-6">
            <h2 className="text-2xl">Commander</h2>
            <p className="mb-6 text-sm text-muted-foreground">Livraison offerte dès 150 DT, sinon 8 DT.</p>

            {utilisateur?.role !== "client" ? (
                <div className="space-y-3">
                    <p className="text-sm">Connectez-vous avec votre email client pour commander ce produit.</p>
                    <Button asChild size="lg" className="h-11 w-full">
                        <Link to={`/connexion?retour=${encodeURIComponent(location.pathname)}`}>Se connecter</Link>
                    </Button>
                </div>
            ) : (
                <form onSubmit={envoyer} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        {variantes.length > 0 && (
                            <div className="space-y-1.5">
                                <Label htmlFor="taille">Taille</Label>
                                <Select value={taille} onValueChange={setTaille} required>
                                    <SelectTrigger id="taille" className="h-10 w-full"><SelectValue placeholder="Choisir" /></SelectTrigger>
                                    <SelectContent>
                                        {variantes.map((v) => (
                                            <SelectItem key={v.taille} value={v.taille} disabled={v.stock <= 0}>
                                                {v.taille}{v.stock <= 0 ? ", épuisée" : ""}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                        <div className={variantes.length > 0 ? "space-y-1.5" : "col-span-2 space-y-1.5"}>
                            <Label htmlFor="quantite">Quantité</Label>
                            <Input id="quantite" type="number" min={1} max={20} required value={quantite}
                                onChange={(e) => setQuantite(Math.max(1, Number(e.target.value) || 1))} className="h-10" />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="paiement">Paiement</Label>
                        <Select value={paiement} onValueChange={setPaiement}>
                            <SelectTrigger id="paiement" className="h-10 w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {Object.entries(PAIEMENTS).map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <Separator />
                    <div className="flex items-baseline justify-between text-sm">
                        <span className="text-muted-foreground">Sous-total</span>
                        <span className="font-semibold tabular-nums">{dt(produit.prix_actuel * quantite)}</span>
                    </div>
                    <Button type="submit" size="lg" className="h-11 w-full text-base"
                        disabled={!disponible || commande.isPending || (variantes.length > 0 && !taille)}>
                        {commande.isPending && <Loader2Icon className="animate-spin" data-icon="inline-start" />}
                        {!disponible ? "Épuisé" : commande.isPending ? "Commande en cours…" : "Commander"}
                    </Button>
                    {commande.isError && <ErreurAlerte erreur={commande.error} titre="Commande refusée" />}
                    {variantes.length > 0 && !taille && disponible && <p className="text-center text-xs text-muted-foreground">Choisissez une taille pour commander.</p>}
                </form>
            )}
            </div>
        </aside>
    );
}
