# WiseSplitter - Features & Guidelines

Welcome to **WiseSplitter**! This dynamic React web application leverages leading AI technology to intelligently read massively unstructured receipt text and files, calculate complex Ontario taxes, and fairly split the bill among your friends mathematically simulating high-end Point of Sale registers!

## Key Features

1. **Intelligent AI Parsing (Powered by Gemini)**
   - Don't worry about standardizing formatting or separating dates and taxes. Just upload your file or paste your raw text!
   - WiseSplitter leverages the **Google Gemini Pro** AI directly in your browser. It aggressively strips through garbage formatting and mathematically isolates exactly what your line items and prices are.

2. **Accurate Ontario POS Tax Engine**
   - General splitting apps calculate tax universally at the bottomline. Real-world retail stores (like Walmart or Metro) explicitly DO NOT. Retail programs actually calculate fractional item discounts individually, physically bound tax rules per-item to exactly 2-decimal rounded precision, and sequentially sums them up.
   - WiseSplitter maps standard mathematical splits matching **identical Real-World POS Algorithm Code** so your sums perfectly parallel strict Canadian retail invoices!
   - **Supported Tiers Natively Identified by AI**:
     - **Standard HST (13%)**: The standard tax slice applied dynamically.
     - **Basic Groceries (0%)**: Tag items to make them completely tax-exempt natively.
     - **Prepared Food Point-of-Sale Rebate (5%)**: For qualifying prepared meals under $4.00, we dynamically omit the 8% provincial tax slice.

3. **Direct Document Uploads (PDF, DOCX, TXT)**
   - Have the actual digital receipt file? Just click the **File Upload** area.
   - The app securely cracks open PDF documents, Microsoft Word (.docx) files, and standard text (.txt) files dynamically right in your browser (no server upload required) and automatically pulls out the messy text so you don't have to copy it manually.

## How to Use

1. **Step 1: Save API Key**
   At the very top, input a free Google Gemini API Key. Since we parse all file formats wildly uniquely, the AI securely acts as our perfect formatter.
   
2. **Step 2: Input the Bill**  
   Click the file upload area to upload a PDF/DOCX of your receipt, or paste the text directly into the box. Then hit **Identify With AI**.

3. **Step 3: Assign and Confirm**  
   - Review all logically extracted items. The AI automatically grabs identical quantities naturally and mathematically defaults the exact tax bounds natively to Canada.
   - Establish your friends mappings. Click "All" for items completely shared.

4. **Step 4: Summary**  
   Final Breakdown mathematically splits the fractional amounts identically proportional using the raw itemized POS sums!
