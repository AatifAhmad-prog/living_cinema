import React from 'react';
import { MotionConfig } from 'framer-motion';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { DemoProvider } from './context/DemoContext';
import App from './App';
import './styles.css';
createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter><DemoProvider><MotionConfig reducedMotion="user"><App /></MotionConfig></DemoProvider></BrowserRouter></React.StrictMode>
);
