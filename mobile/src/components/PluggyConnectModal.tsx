import { MaterialCommunityIcons } from '@expo/vector-icons'
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PLUGGY_INCLUDE_SANDBOX } from '../config/pluggy'
import { useTheme } from '../hooks/useTheme'

interface Props {
  token: string
  /** ID de uma conexão existente: abre direto no formulário para reconectar. */
  updateItem?: string
  onSuccess: (itemId: string) => void
  /** Falha do banco; `itemId` vem quando a conexão chegou a ser criada (para mostrar "Reconectar"). */
  onError: (message: string, itemId?: string) => void
  onClose: () => void
}

type ConnectProps = {
  connectToken: string; updateItem?: string; includeSandbox?: boolean; language?: string; theme?: 'light' | 'dark'
  onSuccess: (data: { item: { id: string } }) => void
  onError: (error: { message: string; data?: { item?: { id: string } } }) => void
  onClose: () => void
}

/**
 * Abre o Pluggy Connect (o widget do agregador) em tela cheia. Quem autentica é o banco, dentro do widget:
 * este app nunca vê a senha. Só funciona no celular (usa WebView); na prévia web o aviso vem da tela.
 */
export function PluggyConnectModal({ token, updateItem, onSuccess, onError, onClose }: Props) {
  const { colors, mode } = useTheme()
  const insets = useSafeAreaInsets()
  if (Platform.OS === 'web') return null
  // Carregado só no celular: o pacote traz um WebView nativo que não existe na versão web.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PluggyConnect } = require('react-native-pluggy-connect') as { PluggyConnect: React.ComponentType<ConnectProps> }
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <View style={styles.bar}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" style={styles.close}>
            <MaterialCommunityIcons name="close" size={24} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.muted }]}>Conexão segura · somente leitura</Text>
        </View>
        <PluggyConnect
          connectToken={token}
          updateItem={updateItem}
          includeSandbox={PLUGGY_INCLUDE_SANDBOX}
          language="pt"
          theme={mode === 'dark' ? 'dark' : 'light'}
          onSuccess={data => onSuccess(data.item.id)}
          onError={error => onError(error.message, error.data?.item?.id)}
          onClose={onClose}
        />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13 },
})
