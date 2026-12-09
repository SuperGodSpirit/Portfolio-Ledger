
import {
    collection,
    doc,
    getDoc,
    getDocFromServer,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { Portfolio, PortfolioId, PortfolioMember, PsrVersion } from "../types/portfolio";
import type { LedgerUser } from "../types/user";

const portfoliosQuery = () => query(collection(db, "portfolios"), orderBy("name", "asc"));

const mapPortfolio = (portfolioDoc: QueryDocumentSnapshot): Portfolio => {
    const data = portfolioDoc.data() as Omit<Portfolio, "id">;
    return {
        ...data,
        id: portfolioDoc.id,
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
    };
};

export const getPortfolios = async (): Promise<Portfolio[]> => {
    const snapshot = await getDocs(portfoliosQuery());
    return snapshot.docs.map(mapPortfolio);
};

export const subscribeToPortfolios = (
    onPortfolios: (portfolios: Portfolio[]) => void,
    onError: (error: Error) => void,
) => onSnapshot(portfoliosQuery(), snapshot => onPortfolios(snapshot.docs.map(mapPortfolio)), onError);

export const getPortfolioById = async (portfolioId: PortfolioId, requireServer = false): Promise<Portfolio | null> => {
    const portfolioRef = doc(db, "portfolios", portfolioId);
    const snapshot = await (requireServer ? getDocFromServer(portfolioRef) : getDoc(portfolioRef));
    if (!snapshot.exists()) return null;
    const data = snapshot.data() as Omit<Portfolio, "id">;
    return {
        ...data,
        id: snapshot.id,
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
    };
};

export const getPortfoliosForUser = async (user: LedgerUser): Promise<Portfolio[]> => {
    if (user.role === "owner" || user.role === "manager") {
        return getPortfolios();
    }

    const assigned = await Promise.all(user.portfolios.map((id) => getPortfolioById(id, true)));
    return assigned.filter((portfolio): portfolio is Portfolio => portfolio !== null)
        .sort((a, b) => a.name.localeCompare(b.name));
};

export const createPsrVersion = async (
    portfolioId: PortfolioId,
    members: PortfolioMember[],
    createdByUid: string
): Promise<string> => {
    const psrRef = collection(db, "portfolios", portfolioId, "psrVersions");
    
    // Determine the next version number
    const psrSnap = await getDocs(psrRef);
    const nextVersion = `v${psrSnap.size + 1}`;

    const newVersion: Omit<PsrVersion, "id"> = {
        portfolioId,
        members,
        validFrom: serverTimestamp() as any,
        createdByUid,
        createdAt: serverTimestamp() as any,
    };

    await setDoc(doc(psrRef, nextVersion), newVersion);
    return nextVersion;
};

export const getPsrVersionMembers = async (portfolioId: PortfolioId, versionId: string): Promise<PortfolioMember[] | undefined> => {
    const snapshot = await getDoc(doc(db, "portfolios", portfolioId, "psrVersions", versionId));
    return snapshot.exists() ? (snapshot.data() as PsrVersion).members : undefined;
};
