// The .scn scene export stays off until a blank scene template ships in public/sp16/ (see src/sampler/sp16-edition.js).
const nextConfig = {
  env: {
    NEXT_PUBLIC_SP16_SCN_EXPORT: '0',
  },
};

export default nextConfig;
