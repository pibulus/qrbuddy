import { Handlers, PageProps } from "$fresh/server.ts";
import VerticalStudio, {
  type ComparisonItem,
  type FAQItem,
  type ValueCard,
} from "../../islands/VerticalStudio.tsx";
import VerticalLandingHead from "../../components/VerticalLandingHead.tsx";
import { getSupabaseUrl } from "../../utils/api.ts";

interface PageData {
  supabaseUrl?: string;
}

export const handler: Handlers<PageData> = {
  GET(_req, ctx) {
    return ctx.render({ supabaseUrl: getSupabaseUrl() ?? undefined });
  },
};

const VALUE_CARDS: ValueCard[] = [
  {
    title: "Cambia la Carta sin Reimprimir",
    desc:
      "Imprime los acrílicos de mesa una sola vez. Actualiza enlaces de temporada, precios o especiales en segundos sin tocar el código.",
  },
  {
    title: "Horario de Desayuno a Cena",
    desc:
      "Un mismo código en la mesa abre la carta de cafetería por la mañana y pasa al menú de cenas o coctelería por la noche.",
  },
  {
    title: "Lectura Rápida en Luz Tenue",
    desc:
      "Cada paleta está calibrada con alto contraste para que las cámaras lean a la primera en comedores con luz cálida o terrazas.",
  },
  {
    title: "SVG para Acrílicos y Lotes",
    desc:
      "Descarga SVG vectorial real o PNG de 3000px con logo central — además de paquetes ZIP para numerar hasta 50 mesas de un jalón.",
  },
];

const COMPARISON_ITEMS: ComparisonItem[] = [
  {
    feature: "Códigos QR Directos",
    free: "Ilimitados · $0 siempre",
    supporter: "Incluidos",
  },
  {
    feature: "Links Editables de Menú",
    free: "5 links editables gratis",
    supporter: "100 links + horarios",
  },
  {
    feature: "Cartas en PDF por QR",
    free: "Archivos de hasta 50 MB",
    supporter: "500 MB + sin marca",
  },
  {
    feature: "Estadísticas y Hora Pico",
    free: "Contador total de escaneos",
    supporter: "Reporte 90 días y CSV",
  },
  {
    feature: "Pasaporte QRBuddy",
    free: "$0 · Sin cuenta",
    supporter: "~$32/año · Pago único",
  },
];

const FAQ_ITEMS: FAQItem[] = [
  {
    q: "¿Se puede cambiar el enlace del menú sin volver a imprimir los códigos de las mesas?",
    a: "Sí. Activa el botón 'Editable tras imprimir + Stats' debajo del enlace antes de descargar. QRBuddy genera un enlace corto editable cuya llave se guarda en el dispositivo y en el Pasaporte de 4 palabras para actualizar el destino cuando cambie la carta. Un QR estático graba el enlace directo en la imagen y no puede modificarse tras imprimirse.",
  },
  {
    q: "¿Qué sucede cuando terminan los 365 días del Pasaporte QRBuddy?",
    a: "El Pasaporte dura 365 días y jamás se cobra en automático. Las funciones gratuitas siguen abiertas, los códigos estáticos funcionan por siempre y los enlaces editables gratuitos mantienen su operación dentro de los límites de uso justo.",
  },
  {
    q: "¿Funciona con menús en PDF, Google Drive, sitios web o plataformas de pedidos?",
    a: "Sí. Acepta cualquier dirección HTTPS — carta web, PDF en Google Drive o Dropbox, o sistema de pedidos en línea — además de permitir generar lotes ZIP de hasta 50 mesas de un jalón.",
  },
  {
    q: "¿Puede un mismo código QR cambiar entre menú matutino y nocturno automáticamente?",
    a: "Sí. Desde el panel de edición (/edit) de cualquier código editable se puede activar el ruteo por horario para mostrar la carta de cafetería en la mañana y el menú de cenas por la noche.",
  },
];

export default function MenusEspanolPage({ data }: PageProps<PageData>) {
  const canonicalUrl = "https://qrbuddy.app/es/menus";
  const title =
    "Códigos QR para Menús de Restaurantes y Cafeterías (Sin Renta Mensual) | QRBuddy";
  const description =
    "Crea códigos QR estáticos o editables para menús de restaurantes, bares y cafeterías. Exportación SVG vectorial gratis, horarios automáticos y cero suscripciones trampa.";

  return (
    <>
      <VerticalLandingHead
        lang="es"
        canonicalUrl={canonicalUrl}
        title={title}
        description={description}
        altLang="en"
        altHref="https://qrbuddy.app/for/menus"
        ogTitle="Códigos QR para Menús de Restaurantes — Sin Rentas Mensuales"
        ogImageAlt="Códigos QR con estilo para menús de restaurantes y cafeterías"
        themeColor="#2E7D32"
        supabaseUrl={data?.supabaseUrl}
        jsonLdName="QRBuddy Estudio de Menús para Restaurantes"
        applicationCategory="BusinessApplication"
        price="49"
        priceCurrency="AUD"
        offerDescription="Pasaporte QRBuddy: A$49 (~$32 USD) por 365 días, un pago sin renovación automática"
        faqItems={FAQ_ITEMS}
      />

      <VerticalStudio
        currentPath="/es/menus"
        lang="es"
        badge="Restaurantes y Cafeterías"
        title="Códigos QR para Menús."
        titleHighlight="Hechos para el Comedor."
        tagline="Genera códigos estáticos eternos o enlaces editables que cambian del desayuno a la cena sin reimprimir acrílicos."
        defaultStyle="matcha"
        defaultUrl="https://qrbuddy.app/demo/menu?lang=es"
        defaultCaption="VER MENÚ"
        homeUrl="/es"
        homeLabel="← Volver al estudio"
        featuresTitle="Para Cafeterías, Bares e Imprentas"
        faqTitle="Preguntas Frecuentes sobre Menús QR"
        valueCards={VALUE_CARDS}
        comparisonTitle="Estudio Gratis vs. Pasaporte QRBuddy"
        comparisonSubtitle="QRs estáticos y 5 links editables gratis; el Pasaporte suma 100 links y analíticas"
        comparisonItems={COMPARISON_ITEMS}
        faqItems={FAQ_ITEMS}
        ctaLabel="Pasaporte QRBuddy →"
      />
    </>
  );
}
