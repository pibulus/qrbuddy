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
    title: "Confirmaciones, Mapas y Regalos",
    desc:
      "Conecta invitaciones al sitio de la boda, ubicación del salón o mesa de regalos con un QR directo eterno o un enlace editable.",
  },
  {
    title: "Galería de 10 Fotos",
    desc:
      "Suelta hasta 10 fotos en el estudio para crear una galería web de 30 días lista para ver y guardar desde cualquier celular.",
  },
  {
    title: "Playlist de la Fiesta",
    desc:
      "Comparte hasta 10 pistas de audio (5 MB por pista) con reproducción continua en el navegador — sin instalar apps.",
  },
  {
    title: "SVG de Alta Papelería",
    desc:
      "Descarga vectores SVG reales y PNG de 3000px con contraste verificado para invitaciones en relieve, serigrafía y tarjetas de mesa.",
  },
];

const COMPARISON_ITEMS: ComparisonItem[] = [
  {
    feature: "QR Directos para Invitaciones",
    free: "Ilimitados · $0 siempre",
    supporter: "Incluidos",
  },
  {
    feature: "Links Editables del Evento",
    free: "5 links editables gratis",
    supporter: "100 links + Portadas",
  },
  {
    feature: "Galería o Mixtape (10)",
    free: "Hasta 10 fotos o pistas",
    supporter: "Incluido + 500 MB",
  },
  {
    feature: "Páginas Sin Marca",
    free: "Sello discreto al pie",
    supporter: "Modo sin marca en 1 clic",
  },
  {
    feature: "Pasaporte QRBuddy",
    free: "$0 · Sin cuenta",
    supporter: "~$32/año · Pago único",
  },
];

const FAQ_ITEMS: FAQItem[] = [
  {
    q: "¿Cómo funcionan las galerías de fotos para bodas en QRBuddy?",
    a: "Las galerías permiten al organizador seleccionar y subir hasta 10 fotos para compartirlas en una presentación deslizable que los invitados ven o descargan al escanear el QR. Para recibir un archivo individual en un buzón protegido por PIN, está disponible la herramienta Buzón en Personalizar.",
  },
  {
    q: "¿Se puede actualizar el enlace de confirmación o mapa después de imprimir las invitaciones?",
    a: "Sí. Activando el botón 'Editable tras imprimir + Stats' antes de descargar el archivo SVG o PNG, el código impreso apunta a un enlace corto editable cuyo destino puede modificarse antes o después de la boda.",
  },
  {
    q: "¿Cuánto tiempo permanecen en línea las galerías de fotos y playlists?",
    a: "Los archivos alojados, galerías de fotos y mixtapes permanecen activos durante 30 días. Los códigos QR estáticos o editables que apuntan a un sitio web externo de boda no tienen límite de 30 días.",
  },
  {
    q: "¿Sirven los archivos SVG para imprenta, serigrafía o grabado en papel?",
    a: "Sí. El botón 'SVG' junto a 'Guardar PNG' descarga trazos vectoriales reales listos para abrir en Illustrator, InDesign, Affinity o Canva.",
  },
];

export default function BodasEspanolPage({ data }: PageProps<PageData>) {
  const canonicalUrl = "https://qrbuddy.app/es/bodas";
  const title =
    "Códigos QR para Bodas, Invitaciones, Confirmaciones y Fotos | QRBuddy";
  const description =
    "Crea códigos QR con estilo para invitaciones de boda, mapas, confirmaciones, galerías de 10 fotos y playlists. Exportación SVG vectorial gratis sin suscripciones.";

  return (
    <>
      <VerticalLandingHead
        lang="es"
        canonicalUrl={canonicalUrl}
        title={title}
        description={description}
        altLang="en"
        altHref="https://qrbuddy.app/for/weddings"
        ogTitle="Códigos QR para Bodas, Invitaciones y Galerías — QRBuddy"
        ogImageAlt="Códigos QR con estilo para invitaciones y detalles de boda"
        themeColor="#BA5566"
        supabaseUrl={data?.supabaseUrl}
        jsonLdName="QRBuddy Estudio de Bodas"
        applicationCategory="LifestyleApplication"
        price="49"
        priceCurrency="AUD"
        offerDescription="Pasaporte QRBuddy: A$49 (~$32 USD) por 365 días, un pago sin renovación automática"
        faqItems={FAQ_ITEMS}
      />

      <VerticalStudio
        currentPath="/es/bodas"
        lang="es"
        badge="Bodas y Celebraciones"
        title="Códigos QR para Bodas."
        titleHighlight="A la Altura de la Papelería."
        tagline="Enlaza invitaciones con confirmaciones, mapas del salón, galerías de 10 fotos o playlists en un solo escaneo."
        defaultStyle="blush"
        defaultUrl="https://qrbuddy.app/demo/wedding?lang=es"
        defaultCaption="NUESTRO DÍA"
        homeUrl="/es"
        homeLabel="← Volver al estudio"
        featuresTitle="Para Invitaciones, Mesas y Recuerdos"
        faqTitle="Preguntas sobre Códigos QR para Bodas"
        valueCards={VALUE_CARDS}
        comparisonTitle="Estudio de Bodas Gratis vs. Pasaporte"
        comparisonSubtitle="QRs estáticos y 5 links editables gratis; el Pasaporte añade páginas sin marca"
        comparisonItems={COMPARISON_ITEMS}
        faqItems={FAQ_ITEMS}
        ctaLabel="Pasaporte QRBuddy →"
      />
    </>
  );
}
