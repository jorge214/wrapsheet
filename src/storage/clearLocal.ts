import AsyncStorage from "@react-native-async-storage/async-storage";

// Dono dos dados locais. Os projetos/perfis no AsyncStorage não têm conta
// associada — este marcador diz de quem são, para o SyncProvider poder limpar
// quando entra outra conta (senão os dados do utilizador anterior apareciam
// na conta nova e o sync até os enviava para a cloud dela).
const LAST_USER_KEY = "sync:lastUserId:v1";

export async function getLastUserId(): Promise<string | null> {
  return AsyncStorage.getItem(LAST_USER_KEY);
}

export async function setLastUserId(id: string): Promise<void> {
  await AsyncStorage.setItem(LAST_USER_KEY, id);
}

export async function forgetLastUser(): Promise<void> {
  await AsyncStorage.removeItem(LAST_USER_KEY);
}

// Sobe de cada vez que os dados locais são apagados (sair da conta, apagar a
// conta, entrar outra). Um download que ia a meio nessa altura traz dados da
// conta ANTERIOR: acabava depois da limpeza e voltava a escrevê-los no
// aparelho — e se entretanto entrasse outra pessoa, a sincronização dela
// enviava-os para a cloud dela. Quem escreve o que veio da rede guarda o
// número antes de pedir e só escreve se ainda for o mesmo.
let limpezas = 0;
export const epocaDosDados = (): number => limpezas;

// Apaga TODOS os dados de utilizador locais (projetos ativos e arquivados,
// perfis e perfil ativo, os dados pessoais do diálogo de exportação —
// `passos:dados-*`: o que se confirmou por folha e o que ficou pendente sem
// rede — e a cópia das ligações às produções, `producao:*`). Preferências do
// aparelho (língua, tema) ficam, e as marcas dos
// primeiros passos (`passos:v1:*`, sem dados pessoais) também.
// Varre por prefixo em vez de seguir os índices — apanha também itens órfãos.
export async function clearLocalUserData(): Promise<void> {
  limpezas++;
  try {
    const all = await AsyncStorage.getAllKeys();
    const doomed = all.filter(
      (k) => k.startsWith("projects:") || k.startsWith("profiles:") || k.startsWith("passos:dados-") || k.startsWith("producao:")
    );
    if (doomed.length) await AsyncStorage.multiRemove([...doomed]);
  } catch (e) {
    console.error("[storage] clearLocalUserData:", e);
  }
}
