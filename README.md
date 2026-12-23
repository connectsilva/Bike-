# Bike Tracker PWA

PWA em português para registrar pedais com GPS, alternar mapa normal/satélite, acompanhar distância/tempo/velocidade, salvar histórico local e exportar GPX.

## Como executar
1. Hospede os arquivos em um endereço HTTPS (ex.: GitHub Pages, Netlify ou servidor próprio).
2. Abra o endereço no Chrome do Android.
3. Permita acesso à localização.
4. Menu do Chrome → **Instalar app** ou **Adicionar à tela inicial**.

Também pode testar em `localhost`. Geolocalização e instalação PWA exigem contexto seguro (HTTPS ou localhost).

## Observações importantes
- O histórico fica no armazenamento local do navegador deste aparelho. Limpar dados do navegador pode apagar os pedais; exporte GPX para backup.
- Mapas usam OpenStreetMap e Esri World Imagery, carregados pela internet. A camada de satélite depende dos serviços e termos da Esri.
- GPS contínuo em segundo plano não é garantido em PWA. Para melhor gravação, mantenha o app aberto e a tela ativa; Android pode suspender localização quando a tela bloqueia.
- Esta é uma primeira versão funcional. Não é um substituto certificado de ciclocomputador.

## Melhorias da v2
- Filtro de precisão do GPS (ignora fixes ruins e saltos), parada/ruído não soma distância; velocidade suavizada.
- Tela mantida ligada durante a gravação (Wake Lock).
- Recuperação automática de pedal interrompido (rascunho salvo a cada 5 pontos e ao pausar).
- Corrigido: a distância "pulava" ao retomar depois de pausar.
- Velocidade máxima, ganho de altitude e total de km no histórico; "Ver no mapa" para cada pedal.
- Mapa segue a posição, mas para de seguir se você arrastar (botão ◎ volta a seguir).
- Leaflet embutido em `vendor/` (funciona offline), cache de tiles limitado, ícones PNG/maskable e botão Instalar.
