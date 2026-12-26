import './globals.css';

export const metadata = {
  title: 'EditTrax Sampler',
  description: 'A virtual SP-16 sampler in the browser. Unofficial; not affiliated with the hardware maker.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
