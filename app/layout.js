// Fonts ship with the app (no request to Google). Fredoka: logo and big titles. Varela Round: all other text (one weight, so anything bold uses Fredoka). Both cover Hebrew.
import '@fontsource-variable/fredoka';
import '@fontsource/varela-round';
import './globals.css';

export const metadata = {
  title: 'Todoco',
  description: 'Turn screenshots, voice notes and messages into tasks you can share.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icons/icon-192.png?v=3',
    apple: '/icons/apple-touch-icon.png?v=3',
  },
  appleWebApp: { capable: true, title: 'Todoco', statusBarStyle: 'default' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#7b4f8b',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
