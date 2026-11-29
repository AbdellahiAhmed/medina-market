import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangleIcon, Loader2Icon, PencilIcon, SearchIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { BadgeStatut, EtatStock, ErreurAlerte, Pagination, Prix, TitrePage, Vide } from "@/components/commun";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    api, dateCourte, decimal, dt, dtArrondi, entier, MOIS, versParams,
    type Commande, type Page, type ProduitResume, type TableauDeBord,
} from "@/lib/api";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Tableau de bord (F6)
// ---------------------------------------------------------------------------
const configGraphique = { chiffreAffaires: { label: "Chiffre d'affaires", color: "var(--chart-1)" } } satisfies ChartConfig;

export function PageTableauDeBord() {
    const [params, setParams] = useSearchParams();
    const annee = params.get("annee") ?? "2025";
    const donnees = useQuery({
        queryKey: ["vendeur", "tableau", annee],
        queryFn: () => api<TableauDeBord>(`/vendeur/tableau-de-bord?annee=${annee}`),
        placeholderData: keepPreviousData,
    });

    const selecteur = (
        <div className="w-36 space-y-1.5">
            <Label htmlFor="annee">Année</Label>
            <Select value={annee} onValueChange={(v) => setParams({ annee: v })}>
                <SelectTrigger id="annee" className="h-10 w-full bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>{["2024", "2025", "2026"].map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
            </Select>
        </div>
    );

    if (donnees.isPending) return <div className="space-y-6"><Skeleton className="h-16 w-1/2" /><Skeleton className="h-28" /><Skeleton className="h-80" /></div>;
    if (donnees.isError) return <ErreurAlerte erreur={donnees.error} />;

    const d = donnees.data;
    const i = d.indicateurs;
    const graphique = d.chiffreAffairesMensuel.map((m) => ({ ...m, libelle: MOIS[m.mois - 1] }));

    return (
        <div className={cn("space-y-8 transition-opacity", donnees.isPlaceholderData && "opacity-60")}>
            <TitrePage titre={d.vendeur.nom_boutique}
                description={`Vos ventes livrées en ${d.annee}${d.vendeur.adresse?.ville ? `, boutique de ${d.vendeur.adresse.ville}` : ""}. Commission de la plateforme : ${Math.round(d.vendeur.taux_commission * 100)} %.`}
                action={selecteur} />

            {(d.catalogue.ruptures > 0 || d.catalogue.stockFaible > 0) && (
                <Alert>
                    <AlertTriangleIcon />
                    <AlertTitle>Stock à surveiller</AlertTitle>
                    <AlertDescription>
                        {d.catalogue.ruptures} produit{d.catalogue.ruptures > 1 ? "s" : ""} épuisé{d.catalogue.ruptures > 1 ? "s" : ""} et {d.catalogue.stockFaible} avec moins de 5 pièces.
                        <Link to="/admin/produits" className="ml-1 font-medium underline underline-offset-4">Mettre à jour le stock</Link>
                    </AlertDescription>
                </Alert>
            )}

            <dl className="grid grid-cols-2 rounded-md border border-t-4 border-t-primary bg-card px-4 lg:grid-cols-5">
                {[
                    ["Ventes livrées", dtArrondi(i.chiffreAffaires), `${entier(i.commandesLivrees)} commandes`],
                    ["Commission plateforme", dtArrondi(i.commission), `${Math.round(d.vendeur.taux_commission * 100)} % des ventes`],
                    ["Panier moyen", dtArrondi(i.panierMoyen), "par commande livrée"],
                    ["Note moyenne", i.noteMoyenne ? `${decimal(i.noteMoyenne, 2)} / 5` : "Aucune", `${entier(i.nombreAvis)} avis`],
                    ["Catalogue", `${d.catalogue.actifs} actifs`, `sur ${d.catalogue.produits} produits`],
                ].map(([titre, valeur, detail], n) => (
                    <div key={titre} className={cn("py-4 pr-4", n > 0 && "lg:border-l lg:pl-5", n % 2 === 1 && "border-l pl-4 lg:pl-5")}>
                        <dt className="text-sm text-muted-foreground">{titre}</dt>
                        <dd className="font-heading text-2xl tabular-nums sm:text-3xl">{valeur}</dd>
                        <dd className="text-xs text-muted-foreground">{detail}</dd>
                    </div>
                ))}
            </dl>

            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Card>
                    <CardHeader>
                        <CardTitle>Chiffre d'affaires par mois</CardTitle>
                        <CardDescription>Montant de vos lignes dans les commandes livrées, en dinars</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {i.commandesLivrees === 0 ? <Vide>Aucune commande livrée en {d.annee}.</Vide> : (
                            <ChartContainer config={configGraphique} className="aspect-auto h-72 w-full">
                                <BarChart data={graphique} margin={{ left: 4, right: 4 }}>
                                    <CartesianGrid vertical={false} />
                                    <XAxis dataKey="libelle" tickLine={false} axisLine={false} tickMargin={8} />
                                    <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => entier(v)} />
                                    <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(v, _n, item) => (
                                        <div className="flex w-full justify-between gap-4">
                                            <span className="text-muted-foreground">{item.payload.commandes} commandes</span>
                                            <span className="font-medium tabular-nums">{dt(Number(v))}</span>
                                        </div>
                                    )} />} />
                                    <Bar dataKey="chiffreAffaires" fill="var(--color-chiffreAffaires)" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ChartContainer>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Note par catégorie</CardTitle>
                        <CardDescription>Moyenne pondérée par le nombre d'avis</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {d.notesParCategorie.length === 0 ? <p className="text-muted-foreground">Aucun avis pour l'instant.</p> : d.notesParCategorie.map((n) => (
                            <div key={n.categorie} className="space-y-1.5">
                                <div className="flex justify-between text-sm">
                                    <span>{n.categorie}</span>
                                    <span><span className="font-semibold tabular-nums">{decimal(n.note, 2)}</span><span className="text-muted-foreground"> sur {n.avis} avis</span></span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
                                    <div className="h-full rounded-full bg-primary" style={{ width: `${(n.note / 5) * 100}%` }} />
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Meilleures ventes {d.annee}</CardTitle>
                    <CardDescription>En pièces vendues, hors commandes annulées ou retournées</CardDescription>
                </CardHeader>
                <CardContent>
                    {d.meilleuresVentes.length === 0 ? <p className="text-muted-foreground">Aucune vente sur la période.</p> : (
                        <Table>
                            <TableHeader>
                                <TableRow><TableHead className="w-12">Rang</TableHead><TableHead>Produit</TableHead><TableHead className="hidden sm:table-cell">Catégorie</TableHead><TableHead className="text-right">Pièces</TableHead><TableHead className="text-right">Ventes</TableHead></TableRow>
                            </TableHeader>
                            <TableBody>
                                {d.meilleuresVentes.map((v, n) => (
                                    <TableRow key={v._id}>
                                        <TableCell className="text-muted-foreground tabular-nums">{n + 1}</TableCell>
                                        <TableCell><Link to={`/produits/${v._id}`} className="font-medium hover:text-primary hover:underline">{v.nom}</Link></TableCell>
                                        <TableCell className="hidden text-muted-foreground sm:table-cell">{v.categorie}</TableCell>
                                        <TableCell className="text-right tabular-nums">{v.quantite}</TableCell>
                                        <TableCell className="text-right tabular-nums">{dtArrondi(v.chiffreAffaires)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Mes produits : modification du stock
// ---------------------------------------------------------------------------
export function PageMesProduits() {
    const [page, setPage] = useState(1);
    const [recherche, setRecherche] = useState("");
    const [q, setQ] = useState("");
    const [edition, setEdition] = useState<ProduitResume | null>(null);
    const produits = useQuery({
        queryKey: ["vendeur", "produits", q, page],
        queryFn: () => api<Page<ProduitResume>>(`/vendeur/produits?${versParams({ q, page, limite: 20 })}`),
        placeholderData: keepPreviousData,
    });

    return (
        <div>
            <TitrePage titre="Mes produits" description="Les produits épuisés ou presque apparaissent en premier. Modifiez le stock après un réassort." />
            <form className="mb-4 flex max-w-md gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setQ(recherche.trim()); setPage(1); }}>
                <div className="relative flex-1">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un de vos produits"
                        aria-label="Chercher un de vos produits" className="h-10 bg-card pl-9" />
                </div>
                <Button type="submit" variant="outline" size="lg" className="h-10">Chercher</Button>
            </form>

            {produits.isPending ? <Skeleton className="h-96" /> : produits.isError ? <ErreurAlerte erreur={produits.error} /> : produits.data.total === 0 ? (
                <Vide>{q ? `Aucun de vos produits ne correspond à « ${q} ».` : "Votre catalogue est vide."}</Vide>
            ) : (
                <>
                    <Card className="py-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4">Produit</TableHead>
                                    <TableHead className="hidden md:table-cell">Catégorie</TableHead>
                                    <TableHead className="text-right">Prix</TableHead>
                                    <TableHead className="text-right">Stock</TableHead>
                                    <TableHead className="hidden sm:table-cell">État</TableHead>
                                    <TableHead className="w-28 pr-4"><span className="sr-only">Action</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className={cn(produits.isPlaceholderData && "opacity-60")}>
                                {produits.data.produits?.map((p) => (
                                    <TableRow key={p._id}>
                                        <TableCell className="max-w-72 pl-4 whitespace-normal">
                                            <Link to={`/produits/${p._id}`} className="font-medium hover:text-primary hover:underline">{p.nom}</Link>
                                            <p className="text-xs text-muted-foreground">Réf. {p.sku}{p.actif === false && ", retiré de la vente"}</p>
                                        </TableCell>
                                        <TableCell className="hidden text-muted-foreground md:table-cell">{p.categorie}</TableCell>
                                        <TableCell className="text-right"><Prix produit={p} /></TableCell>
                                        <TableCell className="text-right font-semibold tabular-nums">
                                            {p.stock}
                                            {p.variantes && p.variantes.length > 0 && <p className="text-xs font-normal text-muted-foreground">{p.variantes.length} tailles</p>}
                                        </TableCell>
                                        <TableCell className="hidden sm:table-cell"><EtatStock stock={p.stock} /></TableCell>
                                        <TableCell className="pr-4 text-right">
                                            <Button variant="outline" onClick={() => setEdition(p)} aria-label={`Modifier le stock de ${p.nom}`}>
                                                <PencilIcon data-icon="inline-start" /> Stock
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                    <Pagination page={produits.data.page} pages={produits.data.pages} onPage={setPage} />
                </>
            )}
            {edition && <DialogStock produit={edition} onClose={() => setEdition(null)} />}
        </div>
    );
}

function DialogStock({ produit, onClose }: { produit: ProduitResume; onClose: () => void }) {
    const client = useQueryClient();
    const tailles = produit.variantes ?? [];
    const [valeurs, setValeurs] = useState<Record<string, string>>(
        tailles.length ? Object.fromEntries(tailles.map((v) => [v.taille, String(v.stock)])) : { "": String(produit.stock) },
    );

    const enregistrer = useMutation({
        mutationFn: async () => {
            // Une requête par taille modifiée ; le serveur recalcule le stock total à chaque fois.
            const modifs = Object.entries(valeurs).filter(([taille, v]) =>
                Number(v) !== (taille ? tailles.find((t) => t.taille === taille)?.stock : produit.stock));
            let resultat: ProduitResume | undefined;
            for (const [taille, v] of modifs) {
                resultat = await api<ProduitResume>(`/vendeur/produits/${produit._id}/stock`, {
                    methode: "PATCH", corps: { stock: Number(v), ...(taille && { taille }) },
                });
            }
            return resultat;
        },
        onSuccess: (resultat) => {
            client.invalidateQueries({ queryKey: ["vendeur"] });
            client.invalidateQueries({ queryKey: ["produit", produit._id] });
            toast.success(resultat ? `Stock mis à jour : ${resultat.stock} pièces` : "Aucune modification", { description: produit.nom });
            onClose();
        },
    });

    const envoyer = (e: FormEvent) => {
        e.preventDefault();
        enregistrer.mutate();
    };

    return (
        <Dialog open onOpenChange={(ouvert) => !ouvert && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={envoyer} className="space-y-5">
                    <DialogHeader>
                        <DialogTitle>Modifier le stock</DialogTitle>
                        <DialogDescription>{produit.nom}</DialogDescription>
                    </DialogHeader>
                    <div className={cn("grid gap-3", tailles.length > 1 && "grid-cols-3")}>
                        {Object.entries(valeurs).map(([taille, v]) => (
                            <div key={taille} className="space-y-1.5">
                                <Label htmlFor={`stock-${taille || "total"}`}>{taille ? `Taille ${taille}` : "Pièces en stock"}</Label>
                                <Input id={`stock-${taille || "total"}`} type="number" min={0} max={100000} step={1} required value={v}
                                    onChange={(e) => setValeurs({ ...valeurs, [taille]: e.target.value })} className="h-10 tabular-nums" />
                            </div>
                        ))}
                    </div>
                    {tailles.length > 0 && (
                        <p className="text-sm text-muted-foreground">
                            Stock total après enregistrement : <span className="font-semibold text-foreground tabular-nums">{Object.values(valeurs).reduce((s, v) => s + (Number(v) || 0), 0)}</span>
                        </p>
                    )}
                    {enregistrer.isError && <ErreurAlerte erreur={enregistrer.error} titre="Stock non enregistré" />}
                    <DialogFooter>
                        <Button type="button" variant="outline" size="lg" onClick={onClose}>Annuler</Button>
                        <Button type="submit" size="lg" disabled={enregistrer.isPending}>
                            {enregistrer.isPending && <Loader2Icon className="animate-spin" data-icon="inline-start" />}
                            Enregistrer
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

// ---------------------------------------------------------------------------
// Commandes reçues
// ---------------------------------------------------------------------------
export function PageCommandesRecues() {
    const [page, setPage] = useState(1);
    const commandes = useQuery({
        queryKey: ["vendeur", "commandes", page],
        queryFn: () => api<{ commandes: Commande[]; total: number; page: number; pages: number }>(`/vendeur/commandes?page=${page}&limite=15`),
        placeholderData: keepPreviousData,
    });

    return (
        <div>
            <TitrePage titre="Commandes reçues"
                description={commandes.data ? `${entier(commandes.data.total)} commandes contiennent au moins un de vos produits. Seules vos lignes sont affichées.` : undefined} />
            {commandes.isPending ? <Skeleton className="h-96" /> : commandes.isError ? <ErreurAlerte erreur={commandes.error} /> : commandes.data.total === 0 ? (
                <Vide>Aucune commande pour l'instant.</Vide>
            ) : (
                <>
                    <Card className="py-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4">Commande</TableHead>
                                    <TableHead>Vos articles</TableHead>
                                    <TableHead className="hidden md:table-cell">Livraison</TableHead>
                                    <TableHead>Statut</TableHead>
                                    <TableHead className="pr-4 text-right">Pour vous</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className={cn(commandes.isPlaceholderData && "opacity-60")}>
                                {commandes.data.commandes.map((c) => (
                                    <TableRow key={c._id}>
                                        <TableCell className="pl-4">
                                            <p className="text-sm font-medium tabular-nums">{c.numero}</p>
                                            <p className="text-xs text-muted-foreground">{dateCourte(c.date_commande)}</p>
                                        </TableCell>
                                        <TableCell className="max-w-80 whitespace-normal text-sm">
                                            {c.lignes.map((l, i) => <p key={i}>{l.quantite} × {l.nom}{l.taille && `, ${l.taille}`}</p>)}
                                        </TableCell>
                                        <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                                            {c.livraison?.adresse?.ville}{c.livraison?.transporteur && <><br />{c.livraison.transporteur}</>}
                                        </TableCell>
                                        <TableCell><BadgeStatut statut={c.statut} /></TableCell>
                                        <TableCell className="pr-4 text-right font-semibold tabular-nums">{dt(c.montantVendeur ?? 0)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                    <Pagination page={commandes.data.page} pages={commandes.data.pages} onPage={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                </>
            )}
        </div>
    );
}
