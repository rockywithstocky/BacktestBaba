import React from 'react';
import { Link } from 'react-router-dom';
import { TrendingUp, Mail, Twitter, Github, Heart } from 'lucide-react';

const Footer = () => {
    const currentYear = new Date().getFullYear();

    return (
        <footer className="bg-white/90 dark:bg-slate-900/90 border-t border-slate-200/80 dark:border-white/10 pt-14 pb-8 relative overflow-hidden transition-colors">
            {/* Background Glow */}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[500px] h-[300px] bg-blue-600/5 dark:bg-blue-600/10 blur-[60px] rounded-full pointer-events-none" />

            <div className="container mx-auto px-6 relative z-10">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-12 mb-12">
                    {/* Brand Column */}
                    <div className="col-span-1 md:col-span-2">
                        <Link to="/" className="flex items-center gap-2.5 mb-4 group w-fit">
                            <div className="p-2 bg-gradient-to-br from-blue-600/15 to-purple-600/15 dark:from-blue-600/20 dark:to-purple-600/20 rounded-xl border border-slate-200 dark:border-white/10 group-hover:border-blue-500/30 transition-colors">
                                <TrendingUp size={22} className="text-blue-600 dark:text-blue-400" />
                            </div>
                            <span className="font-display font-bold text-xl text-slate-900 dark:text-white tracking-tight">
                                StockBacktester<span className="bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent">Pro</span>
                            </span>
                        </Link>
                        <p className="text-slate-600 dark:text-gray-400 leading-relaxed max-w-sm mb-6">
                            Empowering traders with professional-grade backtesting tools, real-time screening, and fundamental analysis. Validate your strategies before you trade.
                        </p>
                        <div className="flex items-center gap-4">
                            <SocialLink href="#" icon={<Twitter size={18} />} label="Twitter" />
                            <SocialLink href="#" icon={<Github size={18} />} label="GitHub" />
                            <SocialLink href="mailto:contact@stockbacktesterpro.com" icon={<Mail size={18} />} label="Email" />
                        </div>
                    </div>

                    {/* Quick Links */}
                    <div>
                        <h4 className="font-display font-semibold text-slate-900 dark:text-white mb-6">Product</h4>
                        <ul className="space-y-3">
                            <FooterLink to="/dashboard">Dashboard Hub</FooterLink>
                            <FooterLink to="/dashboard/backtester">Backtester</FooterLink>
                            <FooterLink to="/dashboard/scanner">Market Scanner</FooterLink>
                            <FooterLink to="/dashboard/model-portfolio">Model Portfolio</FooterLink>
                            <FooterLink to="/dashboard/tracker">Portfolio Tracker</FooterLink>
                            <FooterLink to="/dashboard/terminal">AI Terminal <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25 ml-2 font-semibold">PRO</span></FooterLink>
                        </ul>
                    </div>

                    {/* Company */}
                    <div>
                        <h4 className="font-display font-semibold text-slate-900 dark:text-white mb-6">Company</h4>
                        <ul className="space-y-3">
                            <FooterLink to="#">About Us</FooterLink>
                            <FooterLink to="#">Blog</FooterLink>
                            <FooterLink to="#">Terms of Service</FooterLink>
                            <FooterLink to="#">Privacy Policy</FooterLink>
                        </ul>
                    </div>
                </div>

                {/* Bottom Bar */}
                <div className="pt-8 border-t border-slate-200 dark:border-white/5 flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-slate-500 dark:text-gray-500">
                    <p>© {currentYear} StockBacktester Pro. All rights reserved.</p>
                    <div className="flex items-center gap-1">
                        <span>Made with</span>
                        <Heart size={14} className="text-red-500 fill-red-500/20" />
                        <span>for traders worldwide.</span>
                    </div>
                </div>
            </div>
        </footer>
    );
};

const SocialLink = ({ href, icon, label }) => (
    <a
        href={href}
        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white transition-all hover:-translate-y-1 border border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10"
        aria-label={label}
    >
        {icon}
    </a>
);

const FooterLink = ({ to, children }) => (
    <li>
        <Link to={to} className="text-slate-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center">
            {children}
        </Link>
    </li>
);

export default Footer;
